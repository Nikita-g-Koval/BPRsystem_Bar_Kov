import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css';

import bprDescriptor from './bpr-descriptor.json';
import { validateAllGateways, validateGateway } from './bpmn-gateway-rules.js';
import CustomPaletteProvider from './custom-palette.js';

const bpmnModeler = new BpmnModeler({
    container: '#bpmn-container',
    moddleExtensions: {
        bpr: bprDescriptor
    },
    additionalModules: [
        {
            __init__: ['customPaletteProvider'],
            customPaletteProvider: ['type', CustomPaletteProvider]
        },
    ]
});

window.bpmnModeler = bpmnModeler;

const modeling = bpmnModeler.get('modeling');
const moddle = bpmnModeler.get('moddle');
const elementRegistry = bpmnModeler.get('elementRegistry');
const propertiesContent = document.getElementById('bpmn-properties-content');
const eventBus = bpmnModeler.get('eventBus');
const overlays = bpmnModeler.get('overlays');

// Копки
const diagramNameInput = document.getElementById('diagram-name-input');
const updateBtn = document.getElementById('update-btn');
const saveVersionBtn = document.getElementById('save-version-btn');
const createNewBtn = document.getElementById('create-new-btn');
const deleteBtn = document.getElementById('delete-btn');
const diagramSelect = document.getElementById('diagram-select');

//Чекбоксы
const validationToggle = document.getElementById('validation-toggle');

//Для Меню Версий
const versionsMenuBtn = document.getElementById('versions-menu-btn');
const versionsMenu = document.getElementById('versions-menu');
const versionsList = document.getElementById('versions-list');

// АВТОСОХРАНЕНИЕ
const AUTO_SAVE_DEBOUNCE_MS = 1500;   // пауза после последнего изменения
let pendingAutoSave = false;          // были ли изменения с последнего PUT
let autoSaveTimer = null;
let isAutoSaving = false;
let currentDiagramId = null;
let isLoadingDiagram = false;         
let isSystemUpdate = false;           // перекраска/подсветка — не считаем за пользовательское изменение

//Индикатор автосохранения ОБЛАЧКО
const autoSaveIndicatorEl = document.getElementById('autosave-indicator');
/** Состояния:
 *   'idle'    — нейтральное (серое), когда диаграмма открыта
 *   'success' — последнее сохранение успешно (зелёное)
 *   'error'   — ошибка сохранения (красное)
 */
function setAutoSaveIndicator(state, detail = '') {
    const el = autoSaveIndicatorEl || document.getElementById('autosave-indicator');
    if (!el) return;
    if (!currentDiagramId) { el.hidden = true; return; }

    el.hidden = false;
    el.classList.remove('is-success', 'is-error');
    if (state === 'success') { el.classList.add('is-success'); el.title = detail || 'Сохранено'; }
    else if (state === 'error') { el.classList.add('is-error'); el.title = detail || 'Ошибка сохранения'; }
    else { el.title = detail || 'Автосохранение'; }
}

// Раскраска по типам, пунктир для непрерывающих событий и подсветка невалидных шлюзов.
function runFullRecolor() {
    isSystemUpdate = true;
    try {
        applyAllColors();
        applyAllNonInterruptingStyles();
        highlightInvalidGateways();
    } finally {
        setTimeout(() => { isSystemUpdate = false; }, 0);
    }
}

// Планировщик перекраски элементов
function scheduleFullRecolor() {
    setTimeout(runFullRecolor, 0);
    setTimeout(runFullRecolor, 100);
    setTimeout(runFullRecolor, 300);
}

// Подсчёт общих метрик схемы
function calculateDiagramMetrics() {
    const elementRegistry = bpmnModeler.get('elementRegistry');
    let totalDuration = 0;
    let totalCost = 0;
    let taskCount = 0;
    let maxDuration = 0;
    let bottleneckName = null;

    elementRegistry.forEach(element => {
        // Пропуск стрелок, корневых элементов и лейблов
        if (!element.businessObject) return;

        const bo = element.businessObject;

        // Считаем только задачи (Activity)
        if (bo.$instanceOf('bpmn:Activity')) {
            taskCount++;

            // parseFloat для перевода строки в число
            const duration = parseFloat(bo.duration);
            const cost = parseFloat(bo.cost);

            // !isNaN чтобы узнать, если пользователь передал строку, которую не получилось перевести в число
            if (!isNaN(duration)) {
                totalDuration += duration;
                if (duration > maxDuration) {
                    maxDuration = duration;
                    bottleneckName = bo.name || element.id;
                }
            }
            if (!isNaN(cost)) totalCost += cost;
        }
    });

    return {
        totalDuration,
        totalCost,
        taskCount,
        bottleneckName: bottleneckName || "—",
        bottleneckDuration: maxDuration,
        elementCount: elementRegistry.getAll().length
    };
}

// Обновление метрик
function updateMetricsDisplay() {
    const metrics = calculateDiagramMetrics();

    document.getElementById('metric-tasks').textContent = metrics.taskCount;
    document.getElementById('metric-duration').textContent = metrics.totalDuration;
    document.getElementById('metric-cost').textContent = metrics.totalCost;
}

// Обновление метрик при изменении свойств элементов с debounce
let metricsTimeout;
bpmnModeler.on('commandStack.changed', () => {
    clearTimeout(metricsTimeout);
    metricsTimeout = setTimeout(() => {
        updateMetricsDisplay();
    }, 200);
});

// АВТОМАТИЧЕСКАЯ РАСКРАСКА ПО ТИПУ ЭЛЕМЕНТА
const BPMN_COLORS = {
    events: { fill: '#D5F5E3', stroke: '#239B56' },
    activities: { fill: '#D6EAF8', stroke: '#2874A6' },
    gateways: { fill: '#FCF3CF', stroke: '#D4AC0D' },
    data: { fill: '#E8DAEF', stroke: '#884EA0' },
    flows: { stroke: '#566573' },
    pools: { fill: '#F8F9F9', stroke: '#566573' }
};
// Проверка на пул/дорожку (ПОДЛОЖКА или нет?)
function isContainerElement(element) {
    return !!(element && element.businessObject && (
        element.businessObject.$instanceOf('bpmn:Participant') ||
        element.businessObject.$instanceOf('bpmn:Lane')
    ));
}
// РЕШАЕТ какой цвет у элементы, цветовая группа элемента по BPMN-типу (объект из BPMN_COLORS), null — если красить не нужно.
function getElementColor(element) {
    if (!element || !element.businessObject || element.labelTarget) return null;
    const bo = element.businessObject;

    if (bo.$instanceOf('bpmn:Event')) return BPMN_COLORS.events;
    if (bo.$instanceOf('bpmn:Activity')) return BPMN_COLORS.activities;
    if (bo.$instanceOf('bpmn:Gateway')) return BPMN_COLORS.gateways;
    if (bo.$instanceOf('bpmn:DataObjectReference') ||
        bo.$instanceOf('bpmn:DataStoreReference') ||
        bo.$instanceOf('bpmn:TextAnnotation')) return BPMN_COLORS.data;
    if (bo.$instanceOf('bpmn:SequenceFlow') || bo.$instanceOf('bpmn:MessageFlow')) return BPMN_COLORS.flows;
    if (bo.$instanceOf('bpmn:Participant') || bo.$instanceOf('bpmn:Lane')) return BPMN_COLORS.pools;

    return null;
}
// КРАСИТ - применяет цвет группы элемента напрямую к его SVG
function applyElementColor(element) {
    if (!element || element.labelTarget) return;
    if (element.type === 'label') return;
    if (!element.businessObject) return;

    const colors = getElementColor(element);
    if (!colors) return;

    const gfx = elementRegistry.getGraphics(element);
    if (!gfx) return;

    // Красим напрямую SVG-элементы, не трогая commandStack
    const visual = gfx.querySelector('.djs-visual') || gfx;
    const shapes = visual.querySelectorAll('rect, circle, ellipse, polygon, path');

    shapes.forEach(shape => {
        if (colors.fill) shape.style.fill = colors.fill;
        if (colors.stroke) shape.style.stroke = colors.stroke;
    });
}
// СОБЛЮДАЕТ ПОРЯДОК - раскрашивает все элементы схемы: сначала подложки (пулы/дорожки), потом остальные.
function applyAllColors() {
    const nonContainers = [];
    const containers = [];

    elementRegistry.forEach(element => {
        if (!element || element.labelTarget) return;
        if (element.type === 'label') return;
        if (!element.businessObject) return;

        if (isContainerElement(element)) {
            containers.push(element);
        } else {
            nonContainers.push(element);
        }
    });

    containers.forEach(el => applyElementColor(el));
    nonContainers.forEach(el => applyElementColor(el));
}

// ПЕРЕКРАСКА\ПОДСВЕТКА
bpmnModeler.on('shape.added', event => {
    const el = event.element;
    if (!el || !el.businessObject) return;
    scheduleFullRecolor();
});
// Перекраска при добавлении стрелки (вручную или при импорте) и по завершении импорта схемы.
bpmnModeler.on('connection.added', () => scheduleFullRecolor());
bpmnModeler.on('import.done', () => scheduleFullRecolor());
// Перекраска при перемещении, удалении, ресайзе и undo/redo
const RECOLOR_COMMANDS = [
    'shape.move',
    'elements.move',
    'shape.delete',
    'elements.delete',
    'shape.resize',
    'shape.replace',
    'connection.reconnect',
    'element.updateLabel'
];
RECOLOR_COMMANDS.forEach(command => {
    eventBus.on(`commandStack.${command}.executed`, scheduleFullRecolor);
    eventBus.on(`commandStack.${command}.reverted`, scheduleFullRecolor);
});
eventBus.on('directEditing.complete', scheduleFullRecolor);

//АВТОСОХРАНЕНИЕ
bpmnModeler.on('commandStack.changed', () => {
    if (isSystemUpdate || isAutoSaving || isLoadingDiagram) return;
    if (!currentDiagramId) return;

    pendingAutoSave = true;
    setAutoSaveIndicator('idle', 'Есть несохранённые изменения');

    // дебаунс: PUT уйдёт через AUTO_SAVE_DEBOUNCE_MS после последнего действия
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => { autoSaveTimer = null; runAutoSave(); }, AUTO_SAVE_DEBOUNCE_MS);
});



// ======================
// Overlay-стрелки для входных/выходных данных
// ======================

const DATA_ROLE_OVERLAY_TYPE = 'data-role';

function addDataRoleOverlay(element, role) {
    if (!element || !role) return;

    overlays.remove({ element: element.id, type: DATA_ROLE_OVERLAY_TYPE });

    const fill = role === 'output' ? '#333' : 'none';
    const stroke = '#333';

    const svg = `
        <svg width="16" height="12" viewBox="0 0 16 12" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 6 H12" stroke="${stroke}" stroke-width="1.5" fill="none"/>
            <path d="M9 2 L14 6 L9 10 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>
        </svg>
    `;

    overlays.add(element, DATA_ROLE_OVERLAY_TYPE, {
        position: { top: 4, left: 4 },
        html: `<div style="pointer-events:none;">${svg}</div>`
    });
}

function restoreDataRoleOverlay(element) {
    if (!element || !element.businessObject) return;
    if (!element.businessObject.$instanceOf('bpmn:DataObjectReference')) return;

    const docs = (element.businessObject.documentation || []).map(d => d.text || '').join('\n');
    const match = docs.match(/dataRole:(input|output)/);
    if (match) addDataRoleOverlay(element, match[1]);
}

bpmnModeler.on('import.done', () => {
    elementRegistry.filter(el =>
        el.businessObject && el.businessObject.$instanceOf('bpmn:DataObjectReference')
    ).forEach(restoreDataRoleOverlay);
});

const INNER_EVENT_DEFINITIONS = [
    { type: 'bpmn:MessageEventDefinition', label: 'Сообщение', catching: true, throwing: false },
    { type: 'bpmn:TimerEventDefinition', label: 'Таймер', catching: true, throwing: false },
    { type: 'bpmn:SignalEventDefinition', label: 'Сигнал', catching: true, throwing: true },
    { type: 'bpmn:EscalationEventDefinition', label: 'Эскалация', catching: true, throwing: true },
    { type: 'bpmn:ConditionalEventDefinition', label: 'Условие', catching: true, throwing: false },
    { type: 'bpmn:ErrorEventDefinition', label: 'Ошибка', catching: true, throwing: true },
    { type: 'bpmn:CompensateEventDefinition', label: 'Компенсация', catching: true, throwing: true },
    { type: 'bpmn:LinkEventDefinition', label: 'Ссылка', catching: true, throwing: true }
];

function isMultipleEvent(businessObject) {
    if (!businessObject || !businessObject.$instanceOf('bpmn:Event')) return false;
    const defs = businessObject.eventDefinitions || [];
    return defs.length > 1 || businessObject.parallelMultiple === true;
}

function isParallelMultipleEvent(businessObject) {
    return !!(businessObject && businessObject.parallelMultiple === true);
}

function canBeParallelMultiple(element) {
    if (!element || !element.businessObject) return false;
    const bo = element.businessObject;
    return bo.$instanceOf('bpmn:StartEvent') ||
        bo.$instanceOf('bpmn:IntermediateCatchEvent') ||
        bo.$instanceOf('bpmn:BoundaryEvent');
}

function updateMultipleEventDefinitions(element, selectedTypes, isParallel) {
    const bo = element.businessObject;

    const innerDefs = selectedTypes
        .map(t => moddle.create(t))
        .filter(Boolean);

    if (innerDefs.length < 2) {
        alert('Составное событие должно содержать минимум 2 определения.');
        return;
    }

    innerDefs.forEach(def => { def.$parent = bo; });

    const props = {
        eventDefinitions: innerDefs,
        parallelMultiple: !!isParallel
    };

    modeling.updateProperties(element, props);
}

// ======================
// Непрерывающие события (пунктирная рамка)
// ======================

function applyNonInterruptingStyle(element) {
    if (!element || !element.businessObject) return;
    const bo = element.businessObject;
    const gfx = elementRegistry.getGraphics(element);
    if (!gfx) return;

    if (bo.$instanceOf('bpmn:BoundaryEvent')) {
        gfx.classList.toggle('bpmn-non-interrupting', bo.cancelActivity === false);
    }

    if (bo.$instanceOf('bpmn:StartEvent')) {
        gfx.classList.toggle('bpmn-non-interrupting', bo.isInterrupting === false);
    }
}

function applyAllNonInterruptingStyles() {
    elementRegistry.forEach(el => {
        if (el.businessObject && (
            el.businessObject.$instanceOf('bpmn:BoundaryEvent') ||
            el.businessObject.$instanceOf('bpmn:StartEvent')
        )) {
            applyNonInterruptingStyle(el);
        }
    });
}

// ======================
// Свойства
// ======================

function isType(element, type) {
    return element && element.businessObject.$instanceOf(type);
}

function getElementTypeTitle(element) {
    const bo = element && element.businessObject;
    if (!bo) return 'Элемент';

    const typeMap = [
        ['bpmn:UserTask', 'Пользовательская задача'],
        ['bpmn:ServiceTask', 'Сервисная задача'],
        ['bpmn:ScriptTask', 'Скриптовая задача'],
        ['bpmn:ManualTask', 'Ручная задача'],
        ['bpmn:SendTask', 'Задача отправки'],
        ['bpmn:ReceiveTask', 'Задача получения'],
        ['bpmn:BusinessRuleTask', 'Бизнес-правило'],
        ['bpmn:Task', 'Задача'],
        ['bpmn:SubProcess', 'Подпроцесс'],
        ['bpmn:CallActivity', 'Вызов процесса'],
        ['bpmn:StartEvent', 'Начальное событие'],
        ['bpmn:EndEvent', 'Конечное событие'],
        ['bpmn:IntermediateCatchEvent', 'Промежуточное событие (ловящее)'],
        ['bpmn:IntermediateThrowEvent', 'Промежуточное событие (отправляющее)'],
        ['bpmn:BoundaryEvent', 'Граничное событие'],
        ['bpmn:ExclusiveGateway', 'Эксклюзивный шлюз (XOR)'],
        ['bpmn:ParallelGateway', 'Параллельный шлюз (AND)'],
        ['bpmn:InclusiveGateway', 'Инклюзивный шлюз (OR)'],
        ['bpmn:EventBasedGateway', 'Событийный шлюз'],
        ['bpmn:SequenceFlow', 'Поток управления'],
        ['bpmn:MessageFlow', 'Поток сообщений'],
        ['bpmn:DataObjectReference', 'Объект данных'],
        ['bpmn:DataStoreReference', 'Хранилище данных'],
        ['bpmn:TextAnnotation', 'Текстовая аннотация'],
        ['bpmn:Participant', 'Пул (участник)'],
        ['bpmn:Lane', 'Дорожка'],
        ['bpmn:Process', 'Процесс'],
        ['bpmn:Collaboration', 'Совместная работа'],
        ['bpmn:Group', 'Группа']
    ];

    for (const [type, title] of typeMap) {
        if (bo.$instanceOf(type)) return title;
    }

    return bo.$type ? bo.$type.replace('bpmn:', '') : 'Элемент';
}

function getElementIconClass(element) {
    const bo = element && element.businessObject;
    if (!bo) return 'bpmn-icon-task';

    const iconMap = [
        ['bpmn:UserTask', 'bpmn-icon-user-task'],
        ['bpmn:ServiceTask', 'bpmn-icon-service-task'],
        ['bpmn:ScriptTask', 'bpmn-icon-script-task'],
        ['bpmn:ManualTask', 'bpmn-icon-manual-task'],
        ['bpmn:SendTask', 'bpmn-icon-send-task'],
        ['bpmn:ReceiveTask', 'bpmn-icon-receive-task'],
        ['bpmn:BusinessRuleTask', 'bpmn-icon-business-rule-task'],
        ['bpmn:Task', 'bpmn-icon-task'],
        ['bpmn:SubProcess', 'bpmn-icon-subprocess-expanded'],
        ['bpmn:CallActivity', 'bpmn-icon-call-activity'],
        ['bpmn:StartEvent', 'bpmn-icon-start-event-none'],
        ['bpmn:EndEvent', 'bpmn-icon-end-event-none'],
        ['bpmn:IntermediateCatchEvent', 'bpmn-icon-intermediate-event-catch-none'],
        ['bpmn:IntermediateThrowEvent', 'bpmn-icon-intermediate-event-throw-none'],
        ['bpmn:BoundaryEvent', 'bpmn-icon-intermediate-event-catch-none'],
        ['bpmn:ExclusiveGateway', 'bpmn-icon-gateway-xor'],
        ['bpmn:ParallelGateway', 'bpmn-icon-gateway-parallel'],
        ['bpmn:InclusiveGateway', 'bpmn-icon-gateway-or'],
        ['bpmn:EventBasedGateway', 'bpmn-icon-gateway-eventbased'],
        ['bpmn:SequenceFlow', 'bpmn-icon-connection'],
        ['bpmn:MessageFlow', 'bpmn-icon-connection'],
        ['bpmn:DataObjectReference', 'bpmn-icon-data-object'],
        ['bpmn:DataStoreReference', 'bpmn-icon-data-store'],
        ['bpmn:TextAnnotation', 'bpmn-icon-text-annotation'],
        ['bpmn:Participant', 'bpmn-icon-participant'],
        ['bpmn:Lane', 'bpmn-icon-lane'],
        ['bpmn:Group', 'bpmn-icon-group']
    ];

    for (const [type, icon] of iconMap) {
        if (bo.$instanceOf(type)) return icon;
    }

    return 'bpmn-icon-task';
}

function getElementGroup(element) {
    const bo = element && element.businessObject;
    if (!bo) return 'activities';

    if (bo.$instanceOf('bpmn:Event')) return 'events';
    if (bo.$instanceOf('bpmn:Activity')) return 'activities';
    if (bo.$instanceOf('bpmn:Gateway')) return 'gateways';
    if (bo.$instanceOf('bpmn:DataObjectReference') ||
        bo.$instanceOf('bpmn:DataStoreReference') ||
        bo.$instanceOf('bpmn:TextAnnotation')) return 'data';
    if (bo.$instanceOf('bpmn:Participant') ||
        bo.$instanceOf('bpmn:Lane')) return 'pools';
    if (bo.$instanceOf('bpmn:SequenceFlow') ||
        bo.$instanceOf('bpmn:MessageFlow')) return 'flows';

    return 'activities';
}

function getIconColor(element) {
    const group = getElementGroup(element);

    switch (group) {
        case 'events': return '#239B56';
        case 'activities': return '#2874A6';
        case 'gateways': return '#D4AC0D';
        case 'data': return '#884EA0';
        case 'pools': return '#566573';
        case 'flows': return '#566573';
        default: return '#2874A6';
    }
}

function renderElementCard(element, container) {
    if (!element || !element.businessObject) return;

    const color = getIconColor(element);

    const card = document.createElement('div');
    card.className = 'bpr-element-card';

    const icon = document.createElement('div');
    icon.className = 'bpr-element-card-icon';
    icon.style.color = color;
    icon.style.borderColor = color;
    icon.style.background = color + '14';
    icon.innerHTML = `<span class="bpmn-icon ${getElementIconClass(element)}"></span>`;
    card.appendChild(icon);

    const info = document.createElement('div');
    info.className = 'bpr-element-card-info';

    const title = document.createElement('div');
    title.className = 'bpr-element-card-title';
    title.textContent = getElementTypeTitle(element);
    info.appendChild(title);

    card.appendChild(info);
    container.appendChild(card);
}

function createField(label, key, value, type = 'text') {
    const wrapper = document.createElement('div');
    wrapper.className = 'bpr-field';

    const caption = document.createElement('label');
    caption.textContent = label;

    const input = document.createElement('input');
    input.type = type;
    input.value = value ?? '';

    if (type === 'number') {
        input.min = '0';
        input.step = 'any';
    }

    wrapper.appendChild(caption);
    wrapper.appendChild(input);
    return { wrapper, input, key };
}

function updateBprProperty(element, key, value) {
    const properties = {};
    properties[key] = value === '' ? undefined : value;
    modeling.updateProperties(element, properties);
}

function updateElementName(element, value) {
    modeling.updateLabel(element, value);
}


function updateDocumentation(element, value) {
    const existingDocs = element.businessObject.documentation || [];
    const preservedDataRoles = existingDocs
        .map(d => d.text || '')
        .filter(t => /dataRole:(input|output)/.test(t));

    const newTexts = [];
    if (value.trim()) newTexts.push(value.trim());
    preservedDataRoles.forEach(t => {
        if (!newTexts.includes(t)) newTexts.push(t);
    });

    const documentation = newTexts.map(text => moddle.create('bpmn:Documentation', { text }));
    modeling.updateProperties(element, { documentation });
}

function getDocumentation(element) {
    const docs = element.businessObject.documentation || [];
    return docs
        .map(doc => doc.text || '')
        .filter(t => !/dataRole:(input|output)/.test(t))
        .join('\n');
}

function validateProbabilityInput(input, businessObject, key) {
    const raw = input.value.trim();
    if (raw === '') return true;

    const number = Number(raw);
    if (!Number.isFinite(number) || number < 0 || number > 100) {
        alert('Вероятность должна быть от 0 до 100%.');
        input.value = businessObject[key] ?? '';
        return false;
    }
    return true;
}

function renderMultipleEventEditor(element, container) {
    const bo = element.businessObject;
    if (!isMultipleEvent(bo)) return;

    const isParallel = isParallelMultipleEvent(bo);
    const isThrowing = bo.$instanceOf('bpmn:IntermediateThrowEvent') ||
        bo.$instanceOf('bpmn:EndEvent');

    const section = document.createElement('div');
    section.className = 'bpr-section';
    section.style.marginTop = '20px';
    section.style.borderTop = '1px solid #eee';
    section.style.paddingTop = '15px';

    const title = document.createElement('h5');
    title.textContent = isParallel
        ? 'Параллельное составное событие'
        : 'Составное событие';
    title.style.marginBottom = '10px';
    section.appendChild(title);

    const hint = document.createElement('p');
    hint.style.fontSize = '12px';
    hint.style.color = '#818798';
    hint.style.marginBottom = '10px';
    hint.textContent = 'Выберите определения, входящие в составное событие (минимум 2).';
    section.appendChild(hint);

    if (canBeParallelMultiple(element)) {
        const parallelWrapper = document.createElement('div');
        parallelWrapper.className = 'bpr-field checkbox-field';
        const parallelInput = document.createElement('input');
        parallelInput.type = 'checkbox';
        parallelInput.id = 'chk-parallel-multiple';
        parallelInput.checked = isParallel;
        const parallelLabel = document.createElement('label');
        parallelLabel.htmlFor = parallelInput.id;
        parallelLabel.textContent = 'Параллельное (parallelMultiple)';
        parallelWrapper.appendChild(parallelInput);
        parallelWrapper.appendChild(parallelLabel);
        section.appendChild(parallelWrapper);

        parallelInput.addEventListener('change', () => {
            const selected = collectSelected();
            if (selected.length < 2) {
                alert('Составное событие должно содержать минимум 2 определения.');
                parallelInput.checked = !parallelInput.checked;
                return;
            }
            updateMultipleEventDefinitions(element, selected, parallelInput.checked);
        });
    } else if (isParallel) {
        const warn = document.createElement('p');
        warn.style.fontSize = '12px';
        warn.style.color = '#A04000';
        warn.textContent = 'Параллельное составное событие может быть только ловящим (стартовым, промежуточным обрабатывающим или граничным).';
        section.appendChild(warn);
    }

    const currentTypes = new Set((bo.eventDefinitions || []).map(d => d.$type));

    function collectSelected() {
        const selected = [];
        INNER_EVENT_DEFINITIONS.forEach(d => {
            if (isParallel && !d.catching) return;
            if (isThrowing && !d.throwing) return;
            const cb = section.querySelector('#chk-multi-' + d.type.replace(/[^a-zA-Z]/g, ''));
            if (cb && cb.checked) selected.push(d.type);
        });
        return selected;
    }

    INNER_EVENT_DEFINITIONS.forEach(def => {
        if (isParallel && !def.catching) return;
        if (isThrowing && !def.throwing) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'bpr-field checkbox-field';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = 'chk-multi-' + def.type.replace(/[^a-zA-Z]/g, '');
        input.checked = currentTypes.has(def.type);

        const label = document.createElement('label');
        label.htmlFor = input.id;
        label.textContent = def.label;

        wrapper.appendChild(input);
        wrapper.appendChild(label);
        section.appendChild(wrapper);

        input.addEventListener('change', () => {
            const selected = collectSelected();
            if (selected.length < 2) {
                alert('Составное событие должно содержать минимум 2 определения.');
                input.checked = true;
                return;
            }
            updateMultipleEventDefinitions(element, selected, isParallel);
        });
    });

    container.appendChild(section);
}

function renderProperties(element) {
    propertiesContent.innerHTML = '';

    if (!element || element.labelTarget) {
        propertiesContent.textContent = 'Выберите элемент диаграммы.';
        return;
    }

    renderElementCard(element, propertiesContent);

    const businessObject = element.businessObject;

    const bpmnSection = document.createElement('div');
    const bpmnTitle = document.createElement('h5');
    bpmnTitle.textContent = 'BPMN';
    bpmnSection.appendChild(bpmnTitle);

    const nameField = createField('Название', 'name', businessObject.name);
    nameField.input.addEventListener('change', () => updateElementName(element, nameField.input.value));
    bpmnSection.appendChild(nameField.wrapper);

    const descriptionField = createField('Описание', 'documentation', getDocumentation(element));
    descriptionField.input.addEventListener('change', () => updateDocumentation(element, descriptionField.input.value));
    bpmnSection.appendChild(descriptionField.wrapper);

    propertiesContent.appendChild(bpmnSection);

    const bprSection = document.createElement('div');
    bprSection.className = 'bpr-section';
    const bprTitle = document.createElement('h5');
    bprTitle.textContent = 'Параметры BPR';
    bprSection.appendChild(bprTitle);

    const fields = [];

    function addBprField(label, key, type = 'number') {
        const field = createField(label, key, businessObject[key], type);
        field.input.addEventListener('change', () => {
            const value = field.input.value.trim();

            if (type === 'number') {
                if (value !== '') {
                    const number = Number(value);
                    if (!Number.isFinite(number) || number < 0) {
                        alert('Введите корректное неотрицательное число.');
                        field.input.value = businessObject[key] ?? '';
                        return;
                    }
                }
                if (key === 'successProbability' || key === 'transitionProbability') {
                    if (!validateProbabilityInput(field.input, businessObject, key)) return;
                }
            }

            updateBprProperty(element, key, value);
        });
        fields.push(field);
        bprSection.appendChild(field.wrapper);
    }

    if (isType(element, 'bpmn:Activity')) {
        addBprField('Длительность (мин.)', 'duration');
        addBprField('Стоимость (руб.)', 'cost');
        addBprField('Количество исполнителей', 'resourceCount');
        addBprField('Роль исполнителя', 'resourceRole', 'text');
        addBprField('Вероятность успешного выполнения (%)', 'successProbability');
    }

    if (isType(element, 'bpmn:Event')) {
        addBprField('Время ожидания (мин.)', 'waitingTime');
    }

    if (isType(element, 'bpmn:SequenceFlow')) {
        addBprField('Вероятность перехода (%)', 'transitionProbability');
    }

    if (isType(element, 'bpmn:Gateway')) {
        addBprField('Средняя задержка (мин.)', 'gatewayDelay');
        addBprField('Количество срабатываний', 'activationCount');
    }

    if (fields.length === 0) {
        const message = document.createElement('p');
        message.className = 'text-muted';
        message.textContent = 'Для этого типа элемента дополнительных BPR-параметров пока нет.';
        bprSection.appendChild(message);
    }

    propertiesContent.appendChild(bprSection);

    if (isType(element, 'bpmn:Event') && isMultipleEvent(businessObject)) {
        renderMultipleEventEditor(element, propertiesContent);
    }

    if (isType(element, 'bpmn:Gateway')) {
        const result = validateGateway(element, elementRegistry);
        if (!result.valid) {
            const alertBox = document.createElement('div');
            alertBox.className = 'bpr-gateway-alert';
            alertBox.innerHTML = '<strong>⚠ Нарушение правил шлюза:</strong><br>' +
                result.errors.map(e => '• ' + e).join('<br>');
            propertiesContent.prepend(alertBox);
        }
    }
}

bpmnModeler.on('selection.changed', event => {
    renderProperties(event.newSelection[0]);
    // Обновляем метрики при каждом клике
    updateMetricsDisplay();
});

// ======================
// Старт
// ======================

async function initializeBpmn() {
    try {
        await bpmnModeler.createDiagram();
        setTimeout(() => scheduleFullRecolor(), 50);
        console.log('BPMN-редактор инициализирован!');
    } catch (error) {
        console.error('Ошибка создания BPMN-диаграммы:', error);
    }
}

initializeBpmn();

// Функция валидации содержимого схемы перед сохранением
function validateDiagram() {
    //Если валидация выключена - возвращает пустой массив ошибок
    if (validationToggle && !validationToggle.checked) {
        return [];
    }

    const elementRegistry = bpmnModeler.get('elementRegistry');
    const errors = [];

    // Проверка наличия начального события
    const startEvents = elementRegistry.filter(el =>
        el.type === 'bpmn:StartEvent'
    );

    if (startEvents.length === 0) {
        errors.push('На схеме отсутствует начальное событие (Start Event).');
    }

    // Проверка наличия хотя бы одной задачи (любого типа Activity), кроме подроцесса
    const tasks = elementRegistry.filter(el =>
        el.businessObject &&
        el.businessObject.$instanceOf('bpmn:Activity') &&
        el.type !== 'bpmn:SubProcess' // кроме подпроцесса
    );

    if (tasks.length === 0) {
        errors.push('На схеме отсутствует хотя бы одна задача (Task).');
    }

    // Возвращает список ошибок
    return errors;
}

// ======================
// Отслеживание несохранённых изменений (через сравнение XML)
// ======================

let savedXmlSnapshot = null;  
let diagramDirty = false;

async function captureXmlSnapshot() {
    try {
        const { xml } = await bpmnModeler.saveXML({ format: true });
        savedXmlSnapshot = xml;
        diagramDirty = false;
    } catch (e) {
        console.error('Не удалось снять снимок XML:', e);
    }
}

async function isDiagramDirtyNow() {
    if (!savedXmlSnapshot) return false;
    try {
        const { xml } = await bpmnModeler.saveXML({ format: true });
        return xml !== savedXmlSnapshot;
    } catch (e) {
        return false;
    }
}

bpmnModeler.on('import.done', () => {
    setTimeout(captureXmlSnapshot, 400);
});

window.addEventListener('load', () => {
    setTimeout(captureXmlSnapshot, 400);
});

// ======================
// Модальное окно несохранённых изменений
// ======================

const unsavedModal = document.getElementById('unsaved-modal');
const unsavedSaveBtn = document.getElementById('unsaved-save-btn');
const unsavedSaveNewBtn = document.getElementById('unsaved-save-new-btn');
const unsavedCancelBtn = document.getElementById('unsaved-cancel-btn');

function openUnsavedModal() {
    if (unsavedModal) unsavedModal.hidden = false;
}

function closeUnsavedModal() {
    if (unsavedModal) unsavedModal.hidden = true;
}

if (unsavedCancelBtn) {
    unsavedCancelBtn.addEventListener('click', closeUnsavedModal);
}

if (unsavedModal) {
    const backdrop = unsavedModal.querySelector('.unsaved-modal-backdrop');
    if (backdrop) backdrop.addEventListener('click', closeUnsavedModal);
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && unsavedModal && !unsavedModal.hidden) {
        closeUnsavedModal();
    }
});

// Сохранить изменения в текущей схеме
if (unsavedSaveBtn) {
    unsavedSaveBtn.addEventListener('click', async () => {
        closeUnsavedModal();
        if (updateBtn) updateBtn.click();
    });
}

// Сохранить как новую
if (unsavedSaveNewBtn) {
    unsavedSaveNewBtn.addEventListener('click', () => {
        closeUnsavedModal();
        if (createNewBtn) createNewBtn.click();
    });
}


// ======================
// ЗАГРУЗКА СХЕМ ИЗ БАЗЫ ДАННЫХ
// ======================

async function loadDiagramList() {
    if (!diagramSelect) return;

    const prevValue = diagramSelect.value;   // запомнить

    try {
        const response = await fetch('/api/process/list');
        if (!response.ok) throw new Error('Ошибка загрузки списка');
        const list = await response.json();

        diagramSelect.innerHTML = '<option value="">-- Загрузить сохраненную схему --</option>';
        list.forEach(item => {
            const option = document.createElement('option');
            option.value = item.id;
            const date = new Date(item.createdAt).toLocaleString();
            option.textContent = `${item.name} V${item.version} (${date})`;
            diagramSelect.appendChild(option);
        });

        // восстановили выбор, если он ещё существует в списке
        if (prevValue && [...diagramSelect.options].some(o => o.value === prevValue)) {
            diagramSelect.value = prevValue;
        }
    } catch (error) {
        console.error('Ошибка получения списка схем:', error);
    }
}
async function loadDiagram(xml, id = null) {
    try {
        await bpmnModeler.importXML(xml);
        setTimeout(() => scheduleFullRecolor(), 50);
        console.log("Схема успешно загружена!");
        currentDiagramId = id;
        pendingAutoSave = false;
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
        setAutoSaveIndicator('idle');
    } catch (err) {
        console.error("Ошибка при импорте схемы:", err);
        alert("Не удалось загрузить схему (возможно, поврежден XML).");
    }
    finally {
        // Сбросить флаг после раскраски (она асинхронная)
        setTimeout(() => {
            isLoadingDiagram = false;
            setAutoSaveIndicator('idle');
        }, 500);
    }
    if (versionsMenu && !versionsMenu.hidden) {
        await refreshVersionsDropdown();
    }

    // Пересчитать состояние тулбара после смены текущей диаграммы
    if (typeof window.updateToolbarState === 'function') {
        window.updateToolbarState();
    }
}
if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
        try {
            const diagram_id = diagramSelect?.value;
            if (!diagram_id) {
                alert("Выберите схему в выпадающем списке для её удаления");
                return;
            }

            const confirmed = confirm('Удалить выбранную схему? Это действие нельзя отменить.');
            if (!confirmed) return;

            const response = await fetch(`/api/process/${diagram_id}`, { method: 'DELETE' });
            if (!response.ok) throw new Error('Ошибка удаления диаграммы');

            await bpmnModeler.createDiagram();
            await loadDiagramList();
            if (diagramNameInput) diagramNameInput.value = '';
            if (diagramSelect) diagramSelect.value = '';
            //Сборс счётчика
            currentDiagramId = null;
            setAutoSaveIndicator('idle');
            if (typeof window.updateToolbarState === 'function') {
                window.updateToolbarState();
            }
            console.log("Схема успешно удалена!");
        } catch (err) {
            console.error("Ошибка при удалении схемы:", err);
            alert("Не удалось удалить схему.");
        }
    });
}

if (diagramSelect) {
    diagramSelect.addEventListener('change', async (e) => {
        const id = e.target.value;
        if (!id) return;

        try {
            const response = await fetch(`/api/process/${id}`);
            if (!response.ok) throw new Error('Ошибка получения схемы');

            const process = await response.json();
            await loadDiagram(process.bpmnXml, id);
            if (diagramNameInput) diagramNameInput.value = process.name;
        } catch (error) {
            console.error('Ошибка загрузки схемы:', error);
            alert("Не удалось загрузить схему с сервера.");
        }
    });
}

function startWhenReady(fn) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', fn);
    } else {
        fn();
    }
}

startWhenReady(loadDiagramList);

// ======================
// Валидация шлюзов
// ======================

let isHighlighting = false;

const GATEWAY_ERROR_COLOR = { stroke: '#E67E22', fill: '#FDEBD0' };

function highlightInvalidGateways() {
    if (isHighlighting) return;
    isHighlighting = true;

    try {
        const results = validateAllGateways(elementRegistry);

        // Сброс цветов шлюзов (прямая покраска)
        elementRegistry.filter(el =>
            el.businessObject && el.businessObject.$instanceOf('bpmn:Gateway')
        ).forEach(el => applyElementColor(el));

        // Подсветка ошибочных
        results.forEach(({ element, errors }) => {
            const gfx = elementRegistry.getGraphics(element);
            if (!gfx) return;
            const visual = gfx.querySelector('.djs-visual') || gfx;
            visual.querySelectorAll('rect, circle, ellipse, polygon, path').forEach(shape => {
                shape.style.fill = GATEWAY_ERROR_COLOR.fill;
                shape.style.stroke = GATEWAY_ERROR_COLOR.stroke;
            });
            gfx.setAttribute('title', errors.join('\n'));
        });
    } catch (err) {
        console.error("Ошибка при валидации шлюзов:", err);
    } finally {
        isHighlighting = false;
    }
}

let highlightTimeout;

bpmnModeler.on('commandStack.changed', () => {
    if (isHighlighting) return;
    clearTimeout(highlightTimeout);
    highlightTimeout = setTimeout(() => {
        highlightInvalidGateways();
        applyAllNonInterruptingStyles();
    }, 300);
});

bpmnModeler.on('import.done', () => {
    clearTimeout(highlightTimeout);
    highlightTimeout = setTimeout(() => {
        highlightInvalidGateways();
        applyAllNonInterruptingStyles();
    }, 300);
});

// ======================
// Двойной клик: сворачивание/разворачивание
// ======================

eventBus.on('element.dblclick', (event) => {
    const element = event.element;
    if (!element || !element.businessObject) return;

    const bo = element.businessObject;

    if (bo.$instanceOf('bpmn:SubProcess')) {
        modeling.toggleCollapse(element);
        return;
    }

    if (bo.$instanceOf('bpmn:CallActivity')) {
        const called = bo.calledElement || '（не указан）';
        alert(`Вызов внешнего процесса: ${called}\nДетали нужно смотреть во внешнем определении процесса.`);
    }
});

// ======================
// Закрытие/открытие панели свойств
// ======================

const propertiesPanel = document.getElementById('bpmn-properties-panel');
const propertiesCloseBtn = document.getElementById('bpmn-properties-close');

function closePropertiesPanel() {
    propertiesPanel.classList.add('is-closed');
    propertiesContent.innerHTML = '<p class="text-muted">Выберите элемент диаграммы, чтобы изменить его свойства.</p>';
}

function openPropertiesPanel() {
    propertiesPanel.classList.remove('is-closed');
}

if (propertiesCloseBtn) {
    propertiesCloseBtn.addEventListener('click', closePropertiesPanel);
}

bpmnModeler.on('selection.changed', (event) => {
    const selection = event.newSelection || [];

    if (selection.length > 0) {
        openPropertiesPanel();   // выбрали элемент — панель открывается
    } else {
        closePropertiesPanel();  // сняли выделение (пустой клик, Escape) — закрывается
    }
});

// ======================
// UI верхнего меню: Новая схема / Сохранить / Открыть / Удалить
// ======================

(function initEditorToolbarUI() {
    const newSchemeBtn = document.getElementById('new-scheme-btn');
    const saveMenuBtn = document.getElementById('save-menu-btn');
    const saveMenu = document.getElementById('save-menu');
    const openMenuBtn = document.getElementById('open-menu-btn');
    const openMenu = document.getElementById('open-menu');
    const openMenuList = document.getElementById('open-menu-list');
    const openMenuSearch = document.getElementById('open-menu-search');
    const deleteBtn = document.getElementById('delete-btn');
    const diagramSelect = document.getElementById('diagram-select');
    const newSchemeBox = document.getElementById('new-scheme-box');
    const newSchemeInput = document.getElementById('diagram-name-input');
    const newSchemeConfirm = document.getElementById('new-scheme-confirm-btn');
    const newSchemeCancel = document.getElementById('new-scheme-cancel-btn');
    const createNewBtn = document.getElementById('create-new-btn');

    if (!saveMenuBtn || !saveMenu) return;
    let newSchemeBoxPinned = false;

    // Обработчик кнопки «Версии»
    if (versionsMenuBtn && versionsMenu) {
        versionsMenuBtn.addEventListener('click', async (e) => {
            e.stopPropagation();

            const wasOpen = !versionsMenu.hidden;
            // закрываем другие меню
            document.querySelectorAll('.editor-dropdown-menu').forEach(m => m.hidden = true);
            if (wasOpen) return;

            versionsMenu.hidden = false;
            versionsMenuBtn.setAttribute('aria-expanded', 'true');

            await refreshVersionsDropdown();
        });
    }

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.editor-dropdown')) {
            document.querySelectorAll('.editor-dropdown-menu').forEach(m => m.hidden = true);
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.editor-dropdown-menu').forEach(m => m.hidden = true);
        }
    });

    // ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~Ctrl+S
    document.addEventListener('keydown', (e) => {
        const ctrl = e.ctrlKey || e.metaKey;
        if (!ctrl || e.altKey || e.shiftKey) return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
            t.tagName === 'SELECT' || t.isContentEditable)) {
            return;
        }

        if (e.code === 'KeyS') {
            e.preventDefault(); 
            if (isDiagramSelected()) {
                // Схема уже сохранена — перезаписываем изменения.
                // Валидация и проверка названия уже внутри обработчика updateBtn
                if (updateBtn) updateBtn.click();
            } else {
                // Схема новая — открываем поле для названия
                showNewSchemeBox(true);
                updateToolbarState();
            }
        }
    });


    // ---------- Утилиты ----------

    function closeAllMenus() {
        saveMenu.hidden = true;
        saveMenuBtn.setAttribute('aria-expanded', 'false');

        if (openMenu) openMenu.hidden = true;
        if (openMenuBtn) openMenuBtn.setAttribute('aria-expanded', 'false');
        if (versionsMenu) versionsMenu.hidden = true;
        if (versionsMenuBtn) versionsMenuBtn.setAttribute('aria-expanded', 'false');
    }

    function isDiagramSelected() {
        return !!(diagramSelect && diagramSelect.value);
    }

    function showNewSchemeBox(clearInput = true) {
        if (!newSchemeBox) return;
        newSchemeBox.hidden = false;
        newSchemeBoxPinned = true;
        if (newSchemeInput) {
            if (clearInput) newSchemeInput.value = '';
            newSchemeInput.focus();
        }
    }

    function hideNewSchemeBox() {
        if (newSchemeBox) newSchemeBox.hidden = true;
        newSchemeBoxPinned = false;
    }

    function updateToolbarState() {
        const selected = isDiagramSelected();

        // Удалить — только если схема выбрана
        if (deleteBtn) deleteBtn.hidden = !currentDiagramId;

        // Новая схема — только если открыта сохранённая схема
        if (newSchemeBtn) newSchemeBtn.hidden = !currentDiagramId;


        // Создать новую версию — только если открыта сохранённая схема
        if (saveVersionBtn) saveVersionBtn.hidden = !currentDiagramId;

        // Скрываем блок новой схемы только если он не открыт вручную
        if (selected && !newSchemeBoxPinned) hideNewSchemeBox();

        // Кнопка версии, когда есть текущая диаграмма
        if (versionsMenuBtn) versionsMenuBtn.hidden = !currentDiagramId;
    }

// ======================
// Сохранение(!!!ОБНОВЛЕНИЕ УЖЕ ИМЕЮЩЕЙСЯ, т.е. ПЕРЕЗАПИСЬ) схемы в бд
// ======================

if (updateBtn) {
    updateBtn.addEventListener('click', async () => {
        // Валидация схемы
        const validationErrors = validateDiagram();
        if (validationErrors.length > 0) {
            alert("Схема не может быть сохранена:\n\n" + validationErrors.join('\n'));
            return;
        }

        // Сохранение(обновление) схемы
        try {
            const { xml } = await bpmnModeler.saveXML({ format: true });

            let name = diagramNameInput?.value.trim();
            if (!name) {
                alert("Введите название схемы");
                return;
            }

            if (!isDiagramSelected()) {
                alert("Сначала выберите схему для обновления из списка.");
                return;
            }

            const selectedId = diagramSelect.value;

            // Расчёт метрик
            const metrics = calculateDiagramMetrics();

            // Данные для передачи в fetch
            const data = {
                name: name,
                xml: xml,
                totalDuration: metrics.totalDuration,
                totalCost: metrics.totalCost,
                taskCount: metrics.taskCount,
                bottleneckName: metrics.bottleneckName,
                bottleneckDuration: metrics.bottleneckDuration
            };

            const response = await fetch(`/api/process/${selectedId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            if (response.ok) {
                const result = await response.json();
                await captureXmlSnapshot();
                alert(`Успех! Схема сохранена с ID: ${result.id}`);
                await loadDiagramList();
                console.log("Ответ сервера:", result);
            } else {
            const errorText = await response.text();
            alert("Ошибка при сохранении: " + errorText);
            }
        } catch (err) {
            console.error('Ошибка при отправке:', err);
            alert("Произошла ошибка при отправке схемы.");
        }
});
}

// Обработчик кнопки "Сохранить как новую версию"
if (saveVersionBtn) {
    saveVersionBtn.addEventListener('click', async () => {
        // Валидация схемы
        const validationErrors = validateDiagram();
        if (validationErrors.length > 0) {
            alert("Схема не может быть сохранена:\n\n" + validationErrors.join('\n'));
            return;
        }

        if (!isDiagramSelected()) {
            alert("Сначала выберите схему из списка, чтобы создать её версию.");
            return;
        }

        const selectedId = diagramSelect.value;


        try {
            const { xml } = await bpmnModeler.saveXML({ format: true });
            const name = diagramNameInput?.value.trim() || "Без названия";
            // Расчёт метрик
            const metrics = calculateDiagramMetrics();

            const data = {
                name: name,
                xml: xml,
                parentId: selectedId, // <--- Ссылка на текущую версию(родителя)
                totalDuration: metrics.totalDuration,
                totalCost: metrics.totalCost,
                taskCount: metrics.taskCount,
                bottleneckName: metrics.bottleneckName,
                bottleneckDuration: metrics.bottleneckDuration
            };

            const response = await fetch('/api/process/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            if (response.ok) {
                const result = await response.json();
                alert(`Создана версия ${result.version}!`);
                await loadDiagramList();
                currentDiagramId = result.id;
                if (diagramSelect) diagramSelect.value = result.id;
                setAutoSaveIndicator('idle');
                if (typeof window.updateToolbarState === 'function') {
                    window.updateToolbarState();
                }
            }
        } catch (err) {
            console.error(err);
            alert("Не удалось создать версию.");
        }
    });
}

    // ---------- Кнопка "Новая схема" ----------

    function createFreshDiagram() {
        closeAllMenus();
        hideNewSchemeBox();

        if (window.bpmnModeler) {
            return window.bpmnModeler.createDiagram().then(async () => {
                if (diagramSelect) diagramSelect.value = '';
                if (newSchemeInput) newSchemeInput.value = '';
                currentDiagramId = null;
                setAutoSaveIndicator('idle');
                await captureXmlSnapshot();
                //Cброс счётчика после ручного сохранения
                setAutoSaveIndicator('idle');
                updateToolbarState();
            });
        }
        return Promise.resolve();
    }

    if (newSchemeBtn) {
        newSchemeBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const dirty = await isDiagramDirtyNow();
            if (dirty && isDiagramSelected()) {
                openUnsavedModal();
                return;
            }

            try {
                await createFreshDiagram();
            } catch (err) {
                console.error('Не удалось создать новую схему:', err);
                alert('Не удалось создать новую схему.');
            }
        });
    }

    // ---------- Кнопка "Сохранить" ----------

    saveMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();

        const wasOpen = !saveMenu.hidden;
        closeAllMenus();

        if (isDiagramSelected()) {
            if (!wasOpen) {
                saveMenu.hidden = false;
                saveMenuBtn.setAttribute('aria-expanded', 'true');
            }
        } else {
            showNewSchemeBox(true);
            updateToolbarState();
        }
    });

    // ---------- Пункт "Сохранить как новую схему…" ----------

    if (createNewBtn) {
        createNewBtn.addEventListener('click', () => {
            showNewSchemeBox(true);
        });
    }

    // ---------- Кнопка "Открыть" ----------

    if (openMenuBtn && openMenu && openMenuList) {
        openMenuBtn.addEventListener('click', async (e) => {
            e.stopPropagation();

            const wasOpen = !openMenu.hidden;
            closeAllMenus();
            if (wasOpen) return;

            openMenu.hidden = false;
            openMenuBtn.setAttribute('aria-expanded', 'true');
            openMenuList.innerHTML = '<p class="dropdown-empty">Загрузка списка…</p>';

            if (openMenuSearch) {
                openMenuSearch.value = '';
                setTimeout(() => openMenuSearch.focus(), 0);
            }

            try {
                const response = await fetch('/api/process/list');
                if (!response.ok) throw new Error('Ошибка загрузки списка');
                const list = await response.json();

                if (!list || !list.length) {
                    openMenuList.innerHTML = '<p class="dropdown-empty">Нет сохранённых схем</p>';
                    return;
                }

                openMenuList.innerHTML = '';
                const currentId = diagramSelect ? diagramSelect.value : '';
                const items = [];

                list.forEach(item => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'dropdown-diagram-item' +
                        (String(item.id) === String(currentId) ? ' is-active' : '');

                    const name = document.createElement('span');
                    name.className = 'dropdown-diagram-name';
                    name.textContent = item.name;

                    const meta = document.createElement('span');
                    meta.className = 'dropdown-diagram-meta';
                    const date = item.createdAt
                        ? new Date(item.createdAt).toLocaleString()
                        : '';
                    meta.textContent = `V${item.version}${date ? ' • ' + date : ''}`;

                    btn.appendChild(name);
                    btn.appendChild(meta);

                    btn.addEventListener('click', () => {
                        if (diagramSelect) {
                            diagramSelect.value = item.id;
                            diagramSelect.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                        closeAllMenus();
                        hideNewSchemeBox();
                        updateToolbarState();
                    });

                    btn.dataset.search = `${item.name} V${item.version} ${date}`.toLowerCase();
                    items.push(btn);
                    openMenuList.appendChild(btn);
                });

                const noMatches = document.createElement('p');
                noMatches.className = 'dropdown-empty';
                noMatches.textContent = 'Ничего не найдено';
                noMatches.hidden = true;
                openMenuList.appendChild(noMatches);

                if (openMenuSearch) {
                    const applyFilter = () => {
                        const q = openMenuSearch.value.trim().toLowerCase();
                        let visible = 0;

                        items.forEach(btn => {
                            const match = !q || (btn.dataset.search || '').includes(q);
                            btn.hidden = !match;
                            if (match) visible++;
                        });

                        noMatches.hidden = visible > 0;
                    };

                    openMenuSearch.oninput = applyFilter;
                    applyFilter();
                }
            } catch (err) {
                console.error(err);
                openMenuList.innerHTML = '<p class="dropdown-empty">Не удалось загрузить список</p>';
            }
        });
    }

    // ---------- Инлайн-сохранение новой схемы ----------

    if (newSchemeConfirm) {
        newSchemeConfirm.addEventListener('click', async () => {
            // Валидация схемы
            const validationErrors = validateDiagram();
            if (validationErrors.length > 0) {
                alert("Схема не может быть сохранена:\n\n" + validationErrors.join('\n'));
                return;
            }
            if (!newSchemeInput) return;

            const name = newSchemeInput.value.trim();
            if (!name) {
                alert('Введите название схемы');
                newSchemeInput.focus();
                return;
            }

            try {
                const { xml } = await window.bpmnModeler.saveXML({ format: true });
                // Расчёт метрик
                const metrics = calculateDiagramMetrics();

                // Данные для передачи в fetch
                const data = {
                    name: name,
                    xml: xml,
                    totalDuration: metrics.totalDuration,
                    totalCost: metrics.totalCost,
                    taskCount: metrics.taskCount,
                    bottleneckName: metrics.bottleneckName,
                    bottleneckDuration: metrics.bottleneckDuration
                };

                const response = await fetch('/api/process/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(errorText || 'Ошибка сохранения');
                }

                const result = await response.json();
                alert('Новая схема создана!');

                hideNewSchemeBox();

                if (typeof loadDiagramList === 'function') {
                    await loadDiagramList();
                }
                if (diagramSelect) diagramSelect.value = result.id;
                //Сброс счётчика  для автосохранения
                currentDiagramId = result.id;
                setAutoSaveIndicator('idle');

                await captureXmlSnapshot();
                updateToolbarState();
            } catch (err) {
                console.error(err);
                alert('Не удалось сохранить новую схему.');
            }
        });
    }

    if (newSchemeCancel) {
        newSchemeCancel.addEventListener('click', () => {
            hideNewSchemeBox();
        });
    }

    // ---------- Закрытие меню по клику вне и по Esc ----------

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.editor-dropdown')) closeAllMenus();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeAllMenus();
    });

    // ---------- Синхронизация состояния ----------

    if (diagramSelect) {
        diagramSelect.addEventListener('change', () => {
            if (!newSchemeBoxPinned) hideNewSchemeBox();
            updateToolbarState();
        });
    }

    // Экспортируем наружу, чтобы loadDiagram / createAutoVersion могли её вызвать
    window.updateToolbarState = updateToolbarState;

    // Начальное состояние
    updateToolbarState();
})();

// Запуск АВТОСОХРАНЕНИЯ
async function runAutoSave() {
    if (!currentDiagramId || isAutoSaving || !pendingAutoSave) return;

    isAutoSaving = true;

    try {
        const { xml } = await bpmnModeler.saveXML({ format: true });
        const name = diagramNameInput?.value.trim() || 'Без названия';
        // Расчёт метрик
        const metrics = calculateDiagramMetrics();

        // Данные для передачи в fetch
        const data = {
            name: name,
            xml: xml,
            totalDuration: metrics.totalDuration,
            totalCost: metrics.totalCost,
            taskCount: metrics.taskCount,
            bottleneckName: metrics.bottleneckName,
            bottleneckDuration: metrics.bottleneckDuration
        };

        const response = await fetch(`/api/process/${currentDiagramId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        if (!response.ok) throw new Error(await response.text());

        pendingAutoSave = false;
        setAutoSaveIndicator('success');
        await captureXmlSnapshot();
    } catch (err) {
        console.error('Автосохранение не удалось:', err);
        setAutoSaveIndicator('error', String(err.message || err));
    } finally {
        isAutoSaving = false;
    }
}
// Меню ВЕРСИЙ

async function restoreVersion(v) {
    if (!v || !v.id) return;

    const confirmed = confirm(
        `Восстановить версию ${v.version}` +
        (v.label ? ` («${v.label}»)` : '') +
        `?\n\nТекущие несохранённые изменения будут потеряны.`
    );
    if (!confirmed) return;

    try {
        const res = await fetch(`/api/process/${v.id}`);
        if (!res.ok) throw new Error(await res.text());

        const process = await res.json();

        // loadDiagram сам установит currentDiagramId = v.id,
        // сбросит changesSinceLastVersion, поставит облачко в idle
        await loadDiagram(process.bpmnXml, v.id);

        if (diagramNameInput) diagramNameInput.value = process.name || '';
        if (diagramSelect) diagramSelect.value = v.id;

        // обновляем список версий, чтобы is-current переехал
        await refreshVersionsDropdown();

        console.log('Версия восстановлена:', v.id, 'V' + v.version);
    } catch (err) {
        console.error('Не удалось восстановить версию:', err);
        alert('Не удалось восстановить версию.');
    }
}

async function refreshVersionsDropdown() {
    if (!versionsList) return;

    if (!currentDiagramId) {
        versionsList.innerHTML = '<p class="dropdown-empty">Выберите схему</p>';
        return;
    }

    versionsList.innerHTML = '<p class="dropdown-empty">Загрузка…</p>';

    try {
        const res = await fetch(`/api/process/${currentDiagramId}/versions`);
        if (!res.ok) throw new Error('Ошибка загрузки версий');

        const versions = await res.json();

        if (!versions.length) {
            versionsList.innerHTML = '<p class="dropdown-empty">Версий нет</p>';
            return;
        }

        versionsList.innerHTML = '';

        versions.forEach(v => {
            const item = document.createElement('div');
            item.className = 'version-item' +
                (String(v.id) === String(currentDiagramId) ? ' is-current' : '');

            // Верхняя строка: имя + звёздочка
            const head = document.createElement('div');
            head.className = 'version-item-head';

            const name = document.createElement('span');
            name.className = 'version-item-name';
            name.textContent = v.label || `Версия ${v.version}`;
            head.appendChild(name);
            item.appendChild(head);

            // Мета: номер, авто/ручное, дата
            const meta = document.createElement('span');
            meta.className = 'version-item-meta';
            const date = v.createdAt ? new Date(v.createdAt).toLocaleString() : '';
            meta.textContent = `V${v.version}${v.isAutoSave ? ' • авто' : ''}${date ? ' • ' + date : ''}`;
            item.appendChild(meta);

            // Кнопка «Восстановить» 
            const actions = document.createElement('div');
            actions.className = 'version-item-actions';

            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.className = 'dropdown-item';
            restoreBtn.textContent = 'Восстановить';
            restoreBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                await restoreVersion(v);
            });
            actions.appendChild(restoreBtn);

            item.appendChild(actions);

            versionsList.appendChild(item);
        });
    } catch (err) {
        console.error('Ошибка загрузки версий:', err);
        versionsList.innerHTML = '<p class="dropdown-empty">Не удалось загрузить версии</p>';
    }
}

// ОТМЕНИТЬ/ПОВТОРИТЬ
function initUndoRedoButtons() {
    const toolsStrip =
        document.querySelector('.custom-sidebar-tools') ||
        document.querySelector('.custom-bpmn-sidebar');

    if (!toolsStrip || document.getElementById('undo-btn')) return;

    const commandStack = bpmnModeler.get('commandStack');

    function makeButton(id, label, title, onClick) {
        const btn = document.createElement('button');
        btn.id = id;
        btn.type = 'button';
        btn.className = 'custom-tool-btn undo-redo-btn';
        btn.title = title;
        // Символ рисуем как текст: в bpmn-font иконок undo/redo нет
        btn.innerHTML = `<span style="font-size:17px;line-height:1;">${label}</span>`;
        btn.addEventListener('click', onClick);
        return btn;
    }


    const undoBtn = makeButton('undo-btn', '⟲', 'Отменить (Ctrl+Z)', () => {
        if (commandStack.canUndo()) {
            commandStack.undo();      
        }
    });

    const redoBtn = makeButton('redo-btn', '⟳', 'Повторить (Ctrl+Y)', () => {
        if (commandStack.canRedo()) {
            commandStack.redo();
        }
    });

    toolsStrip.prepend(redoBtn);
    toolsStrip.prepend(undoBtn);

    // Активность кнопок: тусклые, когда действие невозможно
    const syncUndoRedoState = () => {
        undoBtn.disabled = !commandStack.canUndo();
        redoBtn.disabled = !commandStack.canRedo();
    };

    bpmnModeler.on('commandStack.changed', syncUndoRedoState);
    bpmnModeler.on('import.done', syncUndoRedoState);
    syncUndoRedoState();
}

startWhenReady(() => setTimeout(initUndoRedoButtons, 50));

// МАСШТАБ, СЕТКА
function initSidebarViewTools() {
    const toolsStrip =
        document.querySelector('.custom-sidebar-tools') ||
        document.querySelector('.custom-bpmn-sidebar');

    if (!toolsStrip || document.getElementById('zoom-in-btn')) return;

    const canvas = bpmnModeler.get('canvas');
    const container = document.getElementById('bpmn-container');

    // ---------- Состояние ----------
    let gridEnabled = false;

    function makeBtn(id, label, title, onClick) {
        const btn = document.createElement('button');
        btn.id = id;
        btn.type = 'button';
        btn.className = 'custom-tool-btn';
        btn.title = title;
        btn.innerHTML = `<span style="font-size:16px;line-height:1;">${label}</span>`;
        btn.addEventListener('click', onClick);
        return btn;
    }

    // ---------- Zoom ----------
    const zoomInBtn = makeBtn('zoom-in-btn', '＋', 'Приблизить', () => zoomBy(1.2));
    const zoomOutBtn = makeBtn('zoom-out-btn', '−', 'Отдалить', () => zoomBy(1 / 1.2));
    const fitBtn = makeBtn('fit-screen-btn', '⤢', 'Сбросить масштаб (Fit to screen)', () => {
        canvas.zoom('fit-viewport', 'auto');
        syncZoomButtons();
    });

    // ---------- Grid / Snap ----------
    const gridBtn = makeBtn('grid-btn', '▦', 'Показать/скрыть сетку', () => {
        gridEnabled = !gridEnabled;
        applyGrid();
        gridBtn.classList.toggle('is-active', gridEnabled);
    });

    // ---------- Вставка ----------
    toolsStrip.appendChild(zoomInBtn);
    toolsStrip.appendChild(zoomOutBtn);
    toolsStrip.appendChild(fitBtn);
    toolsStrip.appendChild(gridBtn);

    // ---------- Zoom helpers ----------
    function zoomBy(factor) {
        const current = canvas.zoom();
        canvas.zoom(Math.min(4, Math.max(0.2, current * factor)));
        syncZoomButtons();
    }

    function syncZoomButtons() {
        const z = canvas.zoom();
        zoomOutBtn.disabled = z <= 0.2;
        zoomInBtn.disabled = z >= 4;
    }

    // ---------- Grid: реальная SVG-сетка внутри djs-container ----------
    function applyGrid() {
        if (!container) return;

        const djsContainer = container.querySelector('.djs-container');
        if (!djsContainer) return;

        let gridSvg = djsContainer.querySelector('.custom-grid-svg');

        if (!gridEnabled) {
            if (gridSvg) gridSvg.remove();
            return;
        }

        if (!gridSvg) {
            gridSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            gridSvg.classList.add('custom-grid-svg');
            gridSvg.setAttribute('width', '100%');
            gridSvg.setAttribute('height', '100%');
            gridSvg.style.position = 'absolute';
            gridSvg.style.inset = '0';
            gridSvg.style.pointerEvents = 'none';
            gridSvg.style.zIndex = '0';

            const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
            const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
            pattern.setAttribute('id', 'custom-grid-pattern');
            pattern.setAttribute('width', '20');
            pattern.setAttribute('height', '20');
            pattern.setAttribute('patternUnits', 'userSpaceOnUse');

            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', 'M 20 0 L 0 0 0 20');
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke', 'rgba(40,116,166,0.15)');
            path.setAttribute('stroke-width', '1');

            pattern.appendChild(path);
            defs.appendChild(pattern);
            gridSvg.appendChild(defs);

            const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('width', '100%');
            rect.setAttribute('height', '100%');
            rect.setAttribute('fill', 'url(#custom-grid-pattern)');
            gridSvg.appendChild(rect);

            // Вставляем ПЕРВЫМ ребёнком, чтобы сетка была под диаграммой
            djsContainer.insertBefore(gridSvg, djsContainer.firstChild);
        }

        // Синхронизировать сетку с viewbox (чтобы клетки "двигались" вместе с холстом)
        syncGridToViewbox();
    }

    function syncGridToViewbox() {
        const gridSvg = container?.querySelector('.custom-grid-svg');
        if (!gridSvg) return;

        try {
            const vb = canvas.viewbox();
            const pattern = gridSvg.querySelector('#custom-grid-pattern');
            const rect = gridSvg.querySelector('rect');
            if (!pattern || !rect) return;

            // Размер клетки в экранных пикселях = 20 * vb.scale
            const cell = 20 * vb.scale;
            pattern.setAttribute('width', cell);
            pattern.setAttribute('height', cell);

            const path = pattern.querySelector('path');
            if (path) {
                path.setAttribute('d', `M ${cell} 0 L 0 0 0 ${cell}`);
            }

            // Сдвиг сетки по viewbox
            rect.setAttribute('x', (-vb.x * vb.scale) % cell);
            rect.setAttribute('y', (-vb.y * vb.scale) % cell);
            rect.setAttribute('width', '200%');
            rect.setAttribute('height', '200%');
        } catch (e) {
            console.warn('Grid sync error:', e);
        }
    }

    // ---------- Реакции ----------
    bpmnModeler.on('canvas.viewbox.changed', () => {
        syncZoomButtons();
        syncGridToViewbox();
    });

    bpmnModeler.on('import.done', () => {
        setTimeout(() => {
            syncZoomButtons();
            if (gridEnabled) syncGridToViewbox();
        }, 50);
    });

    // Начальное состояние
    syncZoomButtons();
}

// МИНИ КАРТА
function initMinimap() {
    const toolsStrip =
        document.querySelector('.custom-sidebar-tools') ||
        document.querySelector('.custom-bpmn-sidebar');
    if (!toolsStrip || document.getElementById('minimap-btn')) return;

    const canvas = bpmnModeler.get('canvas');
    const container = document.getElementById('bpmn-container');
    if (!container) return;

    // ---------- Кнопка-тумблер ----------
    const btn = document.createElement('button');
    btn.id = 'minimap-btn';
    btn.type = 'button';
    btn.className = 'custom-tool-btn';
    btn.title = 'Показать/скрыть мини-карту';
    btn.innerHTML = `<span style="font-size:15px;line-height:1;">🗺</span>`;
    toolsStrip.appendChild(btn);

    let minimapWrap = null;
    let minimapSvg = null;
    let viewportRect = null;
    let isOpen = false;
    let currentScale = 1;

    function ensureMinimap() {
        if (minimapWrap) return;
        minimapWrap = document.createElement('div');
        minimapWrap.id = 'custom-minimap';
        minimapWrap.className = 'custom-minimap';
        minimapWrap.hidden = true;

        const header = document.createElement('div');
        header.className = 'custom-minimap-header';

        const zoomOut = document.createElement('button');
        zoomOut.type = 'button';
        zoomOut.className = 'custom-minimap-btn';
        zoomOut.textContent = '−';

        const zoomLabel = document.createElement('span');
        zoomLabel.className = 'custom-minimap-zoom';
        zoomLabel.textContent = '100%';

        const zoomIn = document.createElement('button');
        zoomIn.type = 'button';
        zoomIn.className = 'custom-minimap-btn';
        zoomIn.textContent = '+';

        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'custom-minimap-btn custom-minimap-close';
        close.textContent = '×';

        header.appendChild(zoomOut);
        header.appendChild(zoomLabel);
        header.appendChild(zoomIn);
        header.appendChild(close);
        minimapWrap.appendChild(header);

        const body = document.createElement('div');
        body.className = 'custom-minimap-body';
        minimapWrap.appendChild(body);

        minimapSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        minimapSvg.classList.add('custom-minimap-svg');
        body.appendChild(minimapSvg);

        viewportRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        viewportRect.classList.add('custom-minimap-viewport');
        minimapSvg.appendChild(viewportRect);

        container.appendChild(minimapWrap);

        zoomOut.addEventListener('click', () => {
            currentScale = Math.max(0.3, currentScale - 0.1);
            renderMinimap(currentScale);
            zoomLabel.textContent = Math.round(currentScale * 100) + '%';
        });
        zoomIn.addEventListener('click', () => {
            currentScale = Math.min(2, currentScale + 0.1);
            renderMinimap(currentScale);
            zoomLabel.textContent = Math.round(currentScale * 100) + '%';
        });
        close.addEventListener('click', () => toggleMinimap(false));

        minimapWrap._zoomLabel = zoomLabel;
    }

    function getDiagramElements() {
        return bpmnModeler.get('elementRegistry').getAll().filter(el => {
            if (!el || !el.businessObject) return false;
            if (el.type === 'label') return false;

            const bo = el.businessObject;
            if (bo.$instanceOf('bpmn:Process') || bo.$instanceOf('bpmn:Collaboration') || bo.$instanceOf('bpmn:Definitions')) {
                return false;
            }

            // Связи 
            if (bo.$instanceOf('bpmn:SequenceFlow') || bo.$instanceOf('bpmn:MessageFlow') || bo.$instanceOf('bpmn:Association')) {
                return Array.isArray(el.waypoints) && el.waypoints.length >= 2;
            }

            // Для фигур нужны координаты
            return typeof el.x === 'number' && typeof el.y === 'number';
        });
    }

function renderMinimap(scale = 1) {
    if (!minimapSvg) return;
    try {
        const elements = getDiagramElements();

        if (!elements.length) {
            minimapSvg.innerHTML = '';
            minimapSvg.setAttribute('width', 220);
            minimapSvg.setAttribute('height', 150);
            minimapSvg.setAttribute('viewBox', '0 0 220 150');
            return;
        }

        // ---------- BBox с учётом waypoints связей ----------
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        elements.forEach(el => {
            const bo = el.businessObject;
            const isConnection = bo.$instanceOf('bpmn:SequenceFlow') ||
                bo.$instanceOf('bpmn:MessageFlow') ||
                bo.$instanceOf('bpmn:Association');

            if (isConnection) {
                if (Array.isArray(el.waypoints)) {
                    el.waypoints.forEach(pt => {
                        minX = Math.min(minX, pt.x);
                        minY = Math.min(minY, pt.y);
                        maxX = Math.max(maxX, pt.x);
                        maxY = Math.max(maxY, pt.y);
                    });
                }
            } else if (typeof el.x === 'number' && typeof el.y === 'number') {
                minX = Math.min(minX, el.x);
                minY = Math.min(minY, el.y);
                maxX = Math.max(maxX, el.x + (el.width || 0));
                maxY = Math.max(maxY, el.y + (el.height || 0));
            }
        });

        if (!isFinite(minX)) return;

        const padding = 20;
        const bboxW = (maxX - minX) + padding * 2;
        const bboxH = (maxY - minY) + padding * 2;

        const mapW = 220;
        const mapH = 150;
        const fitScale = Math.min(mapW / bboxW, mapH / bboxH) * scale;

        const svgW = Math.max(60, bboxW * fitScale);
        const svgH = Math.max(40, bboxH * fitScale);

        minimapSvg.setAttribute('width', svgW);
        minimapSvg.setAttribute('height', svgH);
        minimapSvg.setAttribute('viewBox', `${minX - padding} ${minY - padding} ${bboxW} ${bboxH}`);

        // ---------- Очистка (viewportRect остаётся) ----------
        Array.from(minimapSvg.children).forEach(child => {
            if (child !== viewportRect) minimapSvg.removeChild(child);
        });

        // ---------- Отрисовка ----------
        elements.forEach(el => {
            const bo = el.businessObject;
            const isConnection = bo.$instanceOf('bpmn:SequenceFlow') ||
                bo.$instanceOf('bpmn:MessageFlow') ||
                bo.$instanceOf('bpmn:Association');

            // --- СВЯЗИ ---
            if (isConnection) {
                if (!Array.isArray(el.waypoints) || el.waypoints.length < 2) return;
                const pointsStr = el.waypoints
                    .map(pt => `${pt.x},${pt.y}`)
                    .join(' ');

                const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
                polyline.setAttribute('points', pointsStr);
                polyline.setAttribute('fill', 'none');
                polyline.setAttribute('stroke', '#566573');
                polyline.setAttribute('stroke-width', 1.2);
                polyline.setAttribute('stroke-linecap', 'round');
                polyline.setAttribute('stroke-linejoin', 'round');

                // Стрелка на конце (опционально) — маленький треугольник
                const last = el.waypoints[el.waypoints.length - 1];
                const prev = el.waypoints[el.waypoints.length - 2];
                const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
                const arrowSize = 6;
                const arrowPts = [
                    `${last.x},${last.y}`,
                    `${last.x - arrowSize * Math.cos(angle - Math.PI / 6)},${last.y - arrowSize * Math.sin(angle - Math.PI / 6)}`,
                    `${last.x - arrowSize * Math.cos(angle + Math.PI / 6)},${last.y - arrowSize * Math.sin(angle + Math.PI / 6)}`
                ].join(' ');

                const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
                arrow.setAttribute('points', arrowPts);
                arrow.setAttribute('fill', '#566573');

                minimapSvg.insertBefore(polyline, viewportRect);
                minimapSvg.insertBefore(arrow, viewportRect);
                return;
            }

            // --- ФИГУРЫ ---
            if (typeof el.x !== 'number' || typeof el.y !== 'number') return;
            const w = el.width || 10;
            const h = el.height || 10;
            let shape;

            if (bo.$instanceOf('bpmn:Event')) {
                shape = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                shape.setAttribute('cx', el.x + w / 2);
                shape.setAttribute('cy', el.y + h / 2);
                shape.setAttribute('r', Math.max(w, h) / 2);
            } else if (bo.$instanceOf('bpmn:Gateway')) {
                shape = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
                const cx = el.x + w / 2, cy = el.y + h / 2;
                const r = Math.max(w, h) / 2;
                shape.setAttribute('points', `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`);
            } else {
                shape = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                shape.setAttribute('x', el.x);
                shape.setAttribute('y', el.y);
                shape.setAttribute('width', w);
                shape.setAttribute('height', h);
            }

            shape.setAttribute('fill', 'rgba(40,116,166,0.15)');
            shape.setAttribute('stroke', '#2874A6');
            shape.setAttribute('stroke-width', 1);
            minimapSvg.insertBefore(shape, viewportRect);
        });

        // ---------- Рамка видимой области ----------
        const vb = canvas.viewbox();
        viewportRect.setAttribute('x', vb.x);
        viewportRect.setAttribute('y', vb.y);
        viewportRect.setAttribute('width', vb.width);
        viewportRect.setAttribute('height', vb.height);
        viewportRect.setAttribute('fill', 'rgba(40,116,166,0.10)');
        viewportRect.setAttribute('stroke', '#2874A6');
        viewportRect.setAttribute('stroke-width', 2);
        viewportRect.setAttribute('vector-effect', 'non-scaling-stroke');

        // ---------- Клик — центрировать холст ----------
        minimapSvg.onclick = (e) => {
            const rect = minimapSvg.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width;
            const relY = (e.clientY - rect.top) / rect.height;
            const targetX = (minX - padding) + relX * bboxW;
            const targetY = (minY - padding) + relY * bboxH;
            const viewbox = canvas.viewbox();
            canvas.viewbox({
                x: targetX - viewbox.width / 2,
                y: targetY - viewbox.height / 2,
                width: viewbox.width,
                height: viewbox.height
            });
        };
    } catch (err) {
        console.warn('Minimap render error:', err);
    }
}

    function toggleMinimap(open) {
        isOpen = typeof open === 'boolean' ? open : !isOpen;
        if (isOpen) {
            ensureMinimap();
            minimapWrap.hidden = false;
            btn.classList.add('is-active');
            requestAnimationFrame(() => {
                renderMinimap(currentScale);
                if (minimapWrap._zoomLabel) {
                    minimapWrap._zoomLabel.textContent = Math.round(currentScale * 100) + '%';
                }
            });
        } else {
            if (minimapWrap) minimapWrap.hidden = true;
            btn.classList.remove('is-active');
        }
    }

    btn.addEventListener('click', () => toggleMinimap());

    let t = null;
    const schedule = () => {
        clearTimeout(t);
        t = setTimeout(() => {
            if (isOpen) renderMinimap(currentScale);
        }, 200);
    };

    bpmnModeler.on('canvas.viewbox.changed', schedule);
    bpmnModeler.on('commandStack.changed', schedule);
    bpmnModeler.on('import.done', schedule);
}

//ЗАГРУЗКА И ВЫГРУЗКА ФАЙЛА
function initFileImportExport() {
    const toolsStrip =
        document.querySelector('.custom-sidebar-tools') ||
        document.querySelector('.custom-bpmn-sidebar');

    if (!toolsStrip || document.getElementById('import-file-btn')) return;

    //Скрытый input для загрузки
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.bpmn,.xml,application/xml,text/xml';
    fileInput.style.display = 'none';
    fileInput.id = 'bpmn-file-input';
    toolsStrip.appendChild(fileInput);
    // Кнопка "Открыть с устройства"
    const importBtn = document.createElement('button');
    importBtn.id = 'import-file-btn';
    importBtn.type = 'button';
    importBtn.className = 'custom-tool-btn';
    importBtn.title = 'Открыть с устройства (.bpmn / .xml)';
    importBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="1.6"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>
        <path d="M12 11v6"/>
        <path d="M9 14l3-3 3 3"/> </svg>`;

    importBtn.addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
    });

    fileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        try {
            const text = await file.text();
            await bpmnModeler.importXML(text);
            setTimeout(() => scheduleFullRecolor(), 50);
            console.log('Файл загружен:', file.name);

            currentDiagramId = null;
            pendingAutoSave = false;
            clearTimeout(autoSaveTimer);
            autoSaveTimer = null;
            setAutoSaveIndicator('idle');
            if (diagramSelect) diagramSelect.value = '';
            if (typeof window.updateToolbarState === 'function') {
                window.updateToolbarState();
            }
            await captureXmlSnapshot();
        } catch (err) {
            console.error('Ошибка открытия файла:', err);
            alert('Не удалось открыть файл. Проверьте, что это корректный BPMN/XML.');
        }
    });

    // ВЫГРУЗКА И МЕНЮ
    // Кнопка "Скачать файл на устройство"
    const exportWrap = document.createElement('div');
    exportWrap.className = 'custom-tools-export-wrap';
    const exportBtn = document.createElement('button');
    exportBtn.id = 'export-file-btn';
    exportBtn.type = 'button';
    exportBtn.className = 'custom-tool-btn';
    exportBtn.title = 'Скачать файл на устройство';
    exportBtn.innerHTML = ` <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="1.6"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3v12"/>
        <path d="M8 11l4 4 4-4"/>
        <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/> </svg>`;
    exportWrap.appendChild(exportBtn);
    const exportMenu = document.createElement('div');
    exportMenu.className = 'custom-export-menu';
    exportMenu.hidden = true;
    const exportFormats = [
        { id: 'bpmn', label: 'BPMN (.bpmn)' },
        { id: 'xml', label: 'XML (.xml)' },
        { id: 'json', label: 'JSON (.json)' },
        { id: 'png', label: 'PNG (.png)' }
    ];
    exportFormats.forEach(fmt => {
        const item = document.createElement('button');
        item.type = 'button';
        item.dataset.format = fmt.id;
        item.textContent = fmt.label;
        item.addEventListener('click', async (e) => {
            e.stopPropagation();
            exportMenu.hidden = true;
            await exportDiagramAs(fmt.id);
        });
        exportMenu.appendChild(item);
    });
    exportWrap.appendChild(exportMenu);
    exportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        exportMenu.hidden = !exportMenu.hidden;
    });
    // Закрытие меню
    document.addEventListener('click', (e) => {
        if (!exportWrap.contains(e.target)) {
            exportMenu.hidden = true;
        }
    });
    toolsStrip.prepend(exportWrap);
    toolsStrip.prepend(importBtn);
}

// ЭКСПОРТ ДИАГРАММЫ В РАЗНЫХ ФОРМАТАХ (.bpmn / .xml / .json / .png)
async function exportDiagramAs(format) {
    try {
        // Имя файла (без расширения)
        let baseName = 'diagram';
        if (diagramNameInput && diagramNameInput.value.trim()) {
            baseName = diagramNameInput.value.trim().replace(/[\\/:*?"<>|]+/g, '_');
        }
        if (format === 'bpmn' || format === 'xml') {
            const { xml } = await bpmnModeler.saveXML({ format: true });
            downloadBlob(
                new Blob([xml], { type: 'application/xml' }),
                `${baseName}.${format}`
            );
            return;
        }
        if (format === 'json') {
            const json = exportDiagramToJson();
            downloadBlob(
                new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }),
                `${baseName}.json`
            );
            return;
        }
        if (format === 'png') {
            await exportDiagramToPng(baseName);
            return;
        }
    } catch (err) {
        console.error('Ошибка экспорта:', err);
        alert('Не удалось выгрузить файл.');
    }
}
// Универсальная функция скачивания
function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
//JSON 
function exportDiagramToJson() {
    const elements = bpmnModeler.get('elementRegistry').getAll();
    const result = {
        exportedAt: new Date().toISOString(),
        elements: []
    };

    elements.forEach(el => {
        if (!el || !el.businessObject) return;
        if (el.type === 'label') return;

        const bo = el.businessObject;
        const item = {
            id: el.id,
            type: bo.$type,
            name: bo.name || null,
            documentation: (bo.documentation || []).map(d => d.text || '').filter(Boolean),
            x: typeof el.x === 'number' ? el.x : null,
            y: typeof el.y === 'number' ? el.y : null,
            width: el.width || null,
            height: el.height || null,
            waypoints: Array.isArray(el.waypoints)
                ? el.waypoints.map(p => ({ x: p.x, y: p.y }))
                : null
        };
        ['duration', 'cost', 'resourceCount', 'resourceRole',
            'successProbability', 'waitingTime', 'transitionProbability',
            'gatewayDelay', 'activationCount'].forEach(k => {
                if (bo[k] !== undefined && bo[k] !== null) item[k] = bo[k];
            });

        result.elements.push(item);
    });

    return result;
}
//PNG
async function exportDiagramToPng(baseName) {
    const { svg } = await bpmnModeler.saveSVG();
    // Чтобы узнать размеры
    const parser = new DOMParser();
    const svgDoc = parser.parseFromString(svg, 'image/svg+xml');
    const svgEl = svgDoc.querySelector('svg');
    let width = parseInt(svgEl.getAttribute('width'), 10);
    let height = parseInt(svgEl.getAttribute('height'), 10);
    if (!width || !height) {
        const vb = svgEl.getAttribute('viewBox') || '';
        const parts = vb.split(/\s+/).map(Number);
        width = parts[2] || 1200;
        height = parts[3] || 800;
    }
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // SVG как изображение
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve();
        };
        img.onerror = reject;
        img.src = url;
    });
    URL.revokeObjectURL(url);
    // Преобразование в PNG-блоб и скачивание
    await new Promise((resolve) => {
        canvas.toBlob((blob) => {
            if (blob) downloadBlob(blob, `${baseName}.png`);
            resolve();
        }, 'image/png');
    });
}

startWhenReady(() => setTimeout(initFileImportExport, 150));

startWhenReady(() => setTimeout(initMinimap, 120));

startWhenReady(() => setTimeout(initSidebarViewTools, 80));
// ======================
// ПОИСК ПО НАЗВАНИЮ ЗАДАЧИ
// ======================
function initTaskSearch() {
    const searchBtn = document.getElementById('search-btn');
    const searchBox = document.getElementById('search-box');
    const searchInput = document.getElementById('search-input');
    const prevBtn = document.getElementById('search-prev-btn');
    const nextBtn = document.getElementById('search-next-btn');
    const clearBtn = document.getElementById('search-clear-btn');
    const counter = document.getElementById('search-counter');

    if (!searchBtn || !searchBox || !searchInput) return;

    const canvas = bpmnModeler.get('canvas');
    const elementRegistry = bpmnModeler.get('elementRegistry');

    let matches = [];        // массив найденных элементов
    let currentIndex = -1;   // индекс текущего совпадения
    let highlightedElement = null;

    // ---------- Утилиты ----------

    function clearHighlight() {
        if (highlightedElement) {
            const gfx = elementRegistry.getGraphics(highlightedElement);
            if (gfx) gfx.classList.remove('bpmn-search-hit');
            highlightedElement = null;
        }
    }

    function highlightElement(element) {
        clearHighlight();
        if (!element) return;
        const gfx = elementRegistry.getGraphics(element);
        if (!gfx) return;
        gfx.classList.add('bpmn-search-hit');
        highlightedElement = element;
    }

    function focusElement(element) {
        if (!element) return;
        try {
            // Центрация холста по элементу
            canvas.scrollToElement(element, { top: 80, left: 80 });
            // Выделение элемента и открытия панели св-в
            const selection = bpmnModeler.get('selection');
            selection.select(element);
        } catch (e) {
            console.warn('Не удалось сфокусироваться на элементе:', e);
        }
        highlightElement(element);
    }

    function updateCounter() {
        if (!counter) return;
        if (matches.length === 0) {
            counter.textContent = searchInput.value.trim() ? '0' : '';
        } else {
            counter.textContent = `${currentIndex + 1} / ${matches.length}`;
        }
    }

    // ---------- Поиск ----------

    function performSearch() {
        const query = searchInput.value.trim().toLowerCase();
        clearHighlight();
        matches = [];
        currentIndex = -1;

        if (!query) {
            updateCounter();
            return;
        }

        // Поиск только для задач (Activity)
        elementRegistry.forEach(el => {
            if (!el || !el.businessObject) return;
            if (el.labelTarget) return;
            if (!el.businessObject.$instanceOf('bpmn:Activity')) return;

            const name = (el.businessObject.name || '').toLowerCase();
            if (name.includes(query)) {
                matches.push(el);
            }
        });

        if (matches.length > 0) {
            currentIndex = 0;
            focusElement(matches[currentIndex]);
        }
        updateCounter();
    }

    function goNext() {
        if (matches.length === 0) return;
        currentIndex = (currentIndex + 1) % matches.length;
        focusElement(matches[currentIndex]);
        updateCounter();
    }

    function goPrev() {
        if (matches.length === 0) return;
        currentIndex = (currentIndex - 1 + matches.length) % matches.length;
        focusElement(matches[currentIndex]);
        updateCounter();
    }

    function resetSearch() {
        searchInput.value = '';
        matches = [];
        currentIndex = -1;
        clearHighlight();
        updateCounter();
    }

    // ---------- События ----------

    searchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasHidden = searchBox.hidden;
        searchBox.hidden = !wasHidden;
        searchBtn.setAttribute('aria-expanded', String(!searchBox.hidden));
        if (!searchBox.hidden) {
            setTimeout(() => searchInput.focus(), 0);
        } else {
            resetSearch();
        }
    });

    // Поиск по мере ввода (debounce)
    let searchTimer = null;
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(performSearch, 250);
    });

    // ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ Enter — следующее совпадение, Shift+Enter — предыдущее
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) goPrev(); else goNext();
        } else if (e.key === 'Escape') {
            searchBox.hidden = true;
            resetSearch();
        }
    });

    if (nextBtn) nextBtn.addEventListener('click', goNext);
    if (prevBtn) prevBtn.addEventListener('click', goPrev);
    if (clearBtn) clearBtn.addEventListener('click', () => {
        resetSearch();
        searchInput.focus();
    });

    // Сброс подсветки при изменении схемы / импорте / клике по холсту
    bpmnModeler.on('import.done', () => {
        matches = [];
        currentIndex = -1;
        clearHighlight();
        updateCounter();
    });

    bpmnModeler.on('commandStack.changed', () => {
        // Пересчитывание совпадений при изменение схемы
        if (!searchBox.hidden && searchInput.value.trim()) {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(performSearch, 300);
        }
    });

    // Клик по холсту = снять подсветку
    eventBus.on('canvas.click', () => {
        clearHighlight();
    });

    updateCounter();
}

startWhenReady(() => setTimeout(initTaskSearch, 100));