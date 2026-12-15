import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css';

import bprDescriptor from './bpr-descriptor.json';
import { validateAllGateways, validateGateway } from './bpmn-gateway-rules.js';

const bpmnModeler = new BpmnModeler({
    container: '#bpmn-container',
    moddleExtensions: {
        bpr: bprDescriptor
    }
});

window.bpmnModeler = bpmnModeler;

const modeling = bpmnModeler.get('modeling');
const moddle = bpmnModeler.get('moddle');
const elementRegistry = bpmnModeler.get('elementRegistry');
const propertiesContent = document.getElementById('bpmn-properties-content');
const eventBus = bpmnModeler.get('eventBus');
const overlays = bpmnModeler.get('overlays');

// ======================
// Автоматическая раскраска по типу
// ======================

const BPMN_COLORS = {
    events: { fill: '#D5F5E3', stroke: '#239B56' },
    activities: { fill: '#D6EAF8', stroke: '#2874A6' },
    gateways: { fill: '#FCF3CF', stroke: '#D4AC0D' },
    data: { fill: '#E8DAEF', stroke: '#884EA0' },
    flows: { stroke: '#566573' }
};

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
    return null;
}

function applyElementColor(element) {
    const colors = getElementColor(element);
    if (colors) modeling.setColor(element, colors);
}

function applyAllColors() {
    elementRegistry.forEach(element => applyElementColor(element));
}

bpmnModeler.on('shape.added', event => setTimeout(() => applyElementColor(event.element), 0));
bpmnModeler.on('connection.added', event => setTimeout(() => applyElementColor(event.element), 0));
bpmnModeler.on('import.done', () => applyAllColors());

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

// ======================
// Составные события (Multiple / ParallelMultiple)
// ======================
// В BPMN 2.0 нет типов MultipleEventDefinition / ParallelMultipleEventDefinition.
// "Составное событие" — это обычное событие, у которого в массиве eventDefinitions
// лежит несколько стандартных EventDefinition (минимум 2).
// "Параллельное составное" — то же самое + булев атрибут parallelMultiple = true
// на самом событии (StartEvent / IntermediateCatchEvent / BoundaryEvent).
// ВАЖНО: параллельное составное может быть только ловящим (catching).
// Оно не может быть IntermediateThrowEvent или EndEvent.

const MULTIPLE_EVENT_MARKERS = [
    'bpmn:MultipleEventDefinition',
    'bpmn:ParallelMultipleEventDefinition'
];

// Стандартные EventDefinition, которые можно вкладывать в составное событие.
// catching/throwing — для фильтрации в редакторе свойств.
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

/**
 * Является ли событие "составным" (несколько eventDefinitions или parallelMultiple).
 */
function isMultipleEvent(businessObject) {
    if (!businessObject || !businessObject.$instanceOf('bpmn:Event')) return false;
    const defs = businessObject.eventDefinitions || [];
    return defs.length > 1 || businessObject.parallelMultiple === true;
}

function isParallelMultipleEvent(businessObject) {
    return !!(businessObject && businessObject.parallelMultiple === true);
}

/**
 * Может ли событие быть параллельным составным.
 * Только ловящие типы: StartEvent, IntermediateCatchEvent, BoundaryEvent.
 */
function canBeParallelMultiple(element) {
    if (!element || !element.businessObject) return false;
    const bo = element.businessObject;
    return bo.$instanceOf('bpmn:StartEvent') ||
        bo.$instanceOf('bpmn:IntermediateCatchEvent') ||
        bo.$instanceOf('bpmn:BoundaryEvent');
}

/**
 * Создаёт businessObject для составного события.
 * ВАЖНО: без обёртки MultipleEventDefinition — просто несколько стандартных
 * EventDefinition в массиве eventDefinitions + $parent для каждого.
 */
function createMultipleEventBusinessObject(type, isParallel) {
    const bo = moddle.create(type, {});

    const innerDefs = [
        moddle.create('bpmn:MessageEventDefinition'),
        moddle.create('bpmn:TimerEventDefinition')
    ];

    // Ключевой момент: $parent обязателен, иначе moddle не сериализует в XML
    innerDefs.forEach(def => {
        def.$parent = bo;
    });

    bo.eventDefinitions = innerDefs;

    if (isParallel) {
        bo.parallelMultiple = true;
    }

    return bo;
}

/**
 * Пересобирает вложенные определения у уже существующего составного события.
 */
function updateMultipleEventDefinitions(element, selectedTypes, isParallel) {
    const bo = element.businessObject;

    const innerDefs = selectedTypes
        .map(t => moddle.create(t))
        .filter(Boolean);

    if (innerDefs.length < 2) {
        alert('Составное событие должно содержать минимум 2 определения.');
        return;
    }

    innerDefs.forEach(def => {
        def.$parent = bo;
    });

    const props = {
        eventDefinitions: innerDefs,
        parallelMultiple: !!isParallel
    };

    modeling.updateProperties(element, props);
}

// ======================
// Непрерывающие события (пунктирная рамка)
// ======================
// В BPMN 2.0 непрерывающее граничное событие задаётся cancelActivity="false",
// а непрерывающее стартовое событие в событийном подпроцессе — isInterrupting="false".
// bpmn-js рисует пунктирную рамку для таких событий автоматически, но только если
// соответствующий атрибут реально установлен на businessObject.

function applyNonInterruptingStyle(element) {
    if (!element || !element.businessObject) return;
    const bo = element.businessObject;
    const gfx = elementRegistry.getGraphics(element);
    if (!gfx) return;

    if (bo.$instanceOf('bpmn:BoundaryEvent')) {
        // cancelActivity=false -> пунктирная рамка (непрерывающее)
        gfx.classList.toggle('bpmn-non-interrupting', bo.cancelActivity === false);
    }

    if (bo.$instanceOf('bpmn:StartEvent')) {
        // isInterrupting=false -> пунктирная рамка (непрерывающее стартовое в подпроцессе)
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

// Перерисовка маркера после изменения свойств
function refreshEventGraphics(element) {
    if (!element || !element.businessObject) return;
    const bo = element.businessObject;

    // Обновляем свойства, чтобы bpmn-js перерисовал маркер (пунктир/сплошная)
    const props = {};
    if (bo.$instanceOf('bpmn:BoundaryEvent')) {
        props.cancelActivity = bo.cancelActivity !== false;
    }
    if (bo.$instanceOf('bpmn:StartEvent')) {
        props.isInterrupting = bo.isInterrupting !== false;
    }

    if (Object.keys(props).length) {
        modeling.updateProperties(element, props);
    }

    applyNonInterruptingStyle(element);
    applyElementColor(element);
}

// ======================
// Свойства
// ======================

function isType(element, type) {
    return element && element.businessObject.$instanceOf(type);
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
    const documentation = value.trim() ? [moddle.create('bpmn:Documentation', { text: value })] : [];
    modeling.updateProperties(element, { documentation });
}

function getDocumentation(element) {
    const docs = element.businessObject.documentation || [];
    return docs.map(doc => doc.text || '').join('\n');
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

    // Переключатель "параллельное" — только для ловящих событий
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
        // Если у генерирующего/завершающего вдруг стоит parallelMultiple — сбрасываем
        const warn = document.createElement('p');
        warn.style.fontSize = '12px';
        warn.style.color = '#A04000';
        warn.textContent = 'Параллельное составное событие может быть только ловящим (стартовым, промежуточным обрабатывающим или граничным).';
        section.appendChild(warn);
        modeling.updateProperties(element, { parallelMultiple: false });
    }

    const currentTypes = new Set(
        (bo.eventDefinitions || []).map(d => d.$type)
    );

    function collectSelected() {
        const selected = [];
        INNER_EVENT_DEFINITIONS.forEach(d => {
            if (isParallel && !d.catching) return;
            if (isThrowing && !d.throwing) return;
            const cb = section.querySelector(
                '#chk-multi-' + d.type.replace(/[^a-zA-Z]/g, '')
            );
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

    const businessObject = element.businessObject;

    const bpmnSection = document.createElement('div');
    const bpmnTitle = document.createElement('h5');
    bpmnTitle.textContent = 'BPMN';
    bpmnSection.appendChild(bpmnTitle);

    const idField = createField('Идентификатор', 'id', businessObject.id);
    idField.input.disabled = true;
    bpmnSection.appendChild(idField.wrapper);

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
            if (value !== '' && type === 'number') {
                const number = Number(value);
                if (!Number.isFinite(number) || number < 0) {
                    alert('Введите корректное неотрицательное число.');
                    field.input.value = businessObject[key] ?? '';
                    return;
                }
            }
            if (key === 'successProbability' || key === 'transitionProbability') {
                const number = Number(value);
                if (value !== '' && (number < 0 || number > 100)) {
                    alert('Вероятность должна быть от 0 до 100%.');
                    field.input.value = businessObject[key] ?? '';
                    return;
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

        const markerSection = document.createElement('div');
        markerSection.className = 'bpr-section';
        markerSection.style.marginTop = '20px';
        markerSection.style.borderTop = '1px solid #eee';
        markerSection.style.paddingTop = '15px';

        const markerTitle = document.createElement('h5');
        markerTitle.textContent = 'Маркеры выполнения (BPMN)';
        markerTitle.style.marginBottom = '10px';
        markerSection.appendChild(markerTitle);

        const loopWrapper = document.createElement('div');
        loopWrapper.className = 'bpr-field checkbox-field';
        const loopInput = document.createElement('input');
        loopInput.type = 'checkbox';
        loopInput.id = 'chk-loop';
        const isLoop = businessObject.loopCharacteristics &&
            businessObject.loopCharacteristics.$type === 'bpmn:StandardLoopCharacteristics';
        loopInput.checked = isLoop;
        const loopLabel = document.createElement('label');
        loopLabel.htmlFor = 'chk-loop';
        loopLabel.textContent = 'Циклическая (Standard Loop)';
        loopWrapper.appendChild(loopInput);
        loopWrapper.appendChild(loopLabel);
        markerSection.appendChild(loopWrapper);

        loopInput.addEventListener('change', () => {
            if (loopInput.checked) {
                const loop = moddle.create('bpmn:StandardLoopCharacteristics');
                modeling.updateProperties(element, { loopCharacteristics: loop });
            } else {
                modeling.updateProperties(element, { loopCharacteristics: undefined });
            }
        });

        const miWrapper = document.createElement('div');
        miWrapper.className = 'bpr-field checkbox-field';
        const miInput = document.createElement('input');
        miInput.type = 'checkbox';
        miInput.id = 'chk-mi';
        const isMI = businessObject.loopCharacteristics &&
            businessObject.loopCharacteristics.$type === 'bpmn:MultiInstanceLoopCharacteristics';
        miInput.checked = isMI;
        const miLabel = document.createElement('label');
        miLabel.htmlFor = 'chk-mi';
        miLabel.textContent = 'Множественные экземпляры (Multi-Instance)';
        miWrapper.appendChild(miInput);
        miWrapper.appendChild(miLabel);
        markerSection.appendChild(miWrapper);

        const miTypeWrapper = document.createElement('div');
        miTypeWrapper.className = 'bpr-field';
        miTypeWrapper.style.display = miInput.checked ? 'block' : 'none';
        miTypeWrapper.style.marginLeft = '24px';

        const miTypeLabel = document.createElement('label');
        miTypeLabel.textContent = 'Тип:';
        miTypeLabel.style.fontSize = '12px';
        miTypeLabel.style.fontWeight = 'normal';

        const miTypeSelect = document.createElement('select');
        miTypeSelect.style.width = '100%';
        miTypeSelect.style.padding = '5px';
        miTypeSelect.style.marginTop = '5px';
        miTypeSelect.innerHTML = `
            <option value="false">Параллельные</option>
            <option value="true">Последовательные</option>
        `;
        if (businessObject.loopCharacteristics && businessObject.loopCharacteristics.isSequential) {
            miTypeSelect.value = 'true';
        }

        miTypeWrapper.appendChild(miTypeLabel);
        miTypeWrapper.appendChild(miTypeSelect);
        markerSection.appendChild(miTypeWrapper);

        miInput.addEventListener('change', () => {
            if (miInput.checked) {
                const mi = moddle.create('bpmn:MultiInstanceLoopCharacteristics', { isSequential: false });
                modeling.updateProperties(element, { loopCharacteristics: mi });
                miTypeWrapper.style.display = 'block';
            } else {
                modeling.updateProperties(element, { loopCharacteristics: undefined });
                miTypeWrapper.style.display = 'none';
            }
        });

        miTypeSelect.addEventListener('change', () => {
            if (miInput.checked) {
                const mi = moddle.create('bpmn:MultiInstanceLoopCharacteristics', {
                    isSequential: miTypeSelect.value === 'true'
                });
                modeling.updateProperties(element, { loopCharacteristics: mi });
            }
        });

        const compWrapper = document.createElement('div');
        compWrapper.className = 'bpr-field checkbox-field';
        const compInput = document.createElement('input');
        compInput.type = 'checkbox';
        compInput.id = 'chk-comp';
        compInput.checked = !!businessObject.isForCompensation;
        const compLabel = document.createElement('label');
        compLabel.htmlFor = 'chk-comp';
        compLabel.textContent = 'Компенсация';
        compWrapper.appendChild(compInput);
        compWrapper.appendChild(compLabel);
        markerSection.appendChild(compWrapper);

        compInput.addEventListener('change', () => {
            modeling.updateProperties(element, { isForCompensation: compInput.checked });
        });

        bprSection.appendChild(markerSection);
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

    // Редактор вложенных определений для составных событий
    if (isType(element, 'bpmn:Event') && isMultipleEvent(businessObject)) {
        renderMultipleEventEditor(element, propertiesContent);
    }

    // Переключатель "непрерывающее" для граничных и стартовых событий
    if (isType(element, 'bpmn:BoundaryEvent') || isType(element, 'bpmn:StartEvent')) {
        const nonInterruptingSection = document.createElement('div');
        nonInterruptingSection.className = 'bpr-section';
        nonInterruptingSection.style.marginTop = '20px';
        nonInterruptingSection.style.borderTop = '1px solid #eee';
        nonInterruptingSection.style.paddingTop = '15px';

        const nonInterruptingTitle = document.createElement('h5');
        nonInterruptingTitle.textContent = 'Прерывание';
        nonInterruptingTitle.style.marginBottom = '10px';
        nonInterruptingSection.appendChild(nonInterruptingTitle);

        const niWrapper = document.createElement('div');
        niWrapper.className = 'bpr-field checkbox-field';

        const niInput = document.createElement('input');
        niInput.type = 'checkbox';
        niInput.id = 'chk-non-interrupting';

        if (isType(element, 'bpmn:BoundaryEvent')) {
            // cancelActivity=false -> непрерывающее (пунктир)
            niInput.checked = businessObject.cancelActivity === false;
        } else {
            // StartEvent: isInterrupting=false -> непрерывающее (пунктир)
            niInput.checked = businessObject.isInterrupting === false;
        }

        const niLabel = document.createElement('label');
        niLabel.htmlFor = 'chk-non-interrupting';
        niLabel.textContent = 'Непрерывающее (пунктирная рамка)';

        niWrapper.appendChild(niInput);
        niWrapper.appendChild(niLabel);
        nonInterruptingSection.appendChild(niWrapper);

        niInput.addEventListener('change', () => {
            if (isType(element, 'bpmn:BoundaryEvent')) {
                // cancelActivity = !checked -> если отмечено "непрерывающее", cancelActivity=false
                modeling.updateProperties(element, { cancelActivity: !niInput.checked });
            } else {
                // StartEvent: isInterrupting = !checked
                modeling.updateProperties(element, { isInterrupting: !niInput.checked });
            }
            // Перерисовать графику (пунктир/сплошная)
            refreshEventGraphics(element);
        });

        propertiesContent.appendChild(nonInterruptingSection);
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

bpmnModeler.on('selection.changed', event => renderProperties(event.newSelection[0]));

// ======================
// Старт
// ======================

async function initializeBpmn() {
    try {
        await bpmnModeler.createDiagram();
        setTimeout(() => {
            applyAllColors();
            applyAllNonInterruptingStyles();
        }, 50);
        console.log('BPMN-редактор инициализирован!');
    } catch (error) {
        console.error('Ошибка создания BPMN-диаграммы:', error);
    }
}

initializeBpmn();


// Сохранение схемы в базу данных
const diagramNameInput = document.getElementById('diagram-name-input');
const saveBtn = document.getElementById('save-btn');
const saveVersionBtn = document.getElementById('save-version-btn');

// Обновление уже имеющейся схемы
if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
        try {
            // Получаем XML из редактора
            const { xml } = await bpmnModeler.saveXML({ format: true });

            let name = diagramNameInput.value.trim();
            if (!name) {
                alert("Введите название схемы");
                return;
            }

            // Текущая выбранная схема(может отсутствовать)
            const selectedId = diagramSelect.value; 
            if (!selectedId) {
                alert("Выберите схему из списка для обновления, если хотите создать новую, нажмите \"Создать новую\"")
                return;
            }

            const data = {
                name: name,
                xml: xml
            };
            
            // Отправляем POST-запрос на наш C# контроллер
            const response = await fetch(`/api/process/${selectedId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(data)
            });

            // Обрабатываем ответ
            if (response.ok) {
                const result = await response.json();
                alert(`Успех! Схема сохранена с ID: ${result.id}`);
                await loadDiagramList(); // Обновление списка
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

// Создание новой схемы
document.getElementById('create-new-btn').addEventListener('click', async () => {
    try {
        const { xml } = await bpmnModeler.saveXML({ format: true });
        let name = diagramNameInput.value.trim();
        if (!name) {
            alert("Введите название схемы");
            return;
        }

        const response = await fetch('/api/process/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name, xml: xml }) // parentId отсутствует
        });

        if (response.ok) {
            const result = await response.json();
            alert("Новая схема создана!");
            await loadDiagramList();
            diagramSelect.value = result.id; // Выделяем новую схему в списке
        }
    } catch (err) { console.error(err); }
});

// Сохранение новой версии уже существующей схемы
if (saveVersionBtn) {
    saveVersionBtn.addEventListener('click', async () => {

        // Получение id выбранной схемы из выпадающего списка
        const selectedId = diagramSelect.value; 

        if (!selectedId) {
            alert("Сначала выберите схему из списка, чтобы создать её версию.");
            return;
        }

        try {
            const { xml } = await bpmnModeler.saveXML({ format: true });
            const name = diagramNameInput.value.trim() || "Без названия";

            const data = {
                name: name,
                xml: xml,
                parentId: selectedId // <--- Ссылаемся на текущую версию
            };

            const response = await fetch('/api/process/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            if (response.ok) {
                const result = await response.json();
                alert(`Создана версия ${result.version}!`);
                await loadDiagramList(); // Обновляем список

                // Выделяем новую версию в списке
                diagramSelect.value = result.id; 
            }
        } catch (err) {
            console.error(err);
            alert("Не удалось создать версию.");
        }
    });
}

// ======================
// ЗАГРУЗКА СХЕМ ИЗ БАЗЫ ДАННЫХ
// ======================

const diagramSelect = document.getElementById('diagram-select');

// Функция загрузки списка схем
async function loadDiagramList() {
    if (!diagramSelect) return;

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
    } catch (error) {
        console.error('Ошибка получения списка схем:', error);
    }
}

// Функция загрузки конкретной схемы на холст
async function loadDiagram(xml) {
    try {
        await bpmnModeler.importXML(xml);

        setTimeout(() => {
            applyAllColors();
            applyAllNonInterruptingStyles();
        }, 50);

        console.log("Схема успешно загружена!");
    } catch (err) {
        console.error("Ошибка при импорте схемы:", err);
        alert("Не удалось загрузить схему (возможно, поврежден XML).");
    }
}

// Функция удаления конкретной схемы из бд
const deleteBtn = document.getElementById('delete-btn');

if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
        try {
            const diagram_id = diagramSelect.value;
            if (!diagram_id) {
                alert("Выберите схему в выпадающем списке для её удаления");
                return;
            };

            const response = await fetch(`/api/process/${diagram_id}`,
                {
                    method: 'DELETE'
                });
            if (!response.ok) throw new Error('Ошибка удаления диаграммы');

            // Очистить холст (создать новую пустую диаграмму)
            await bpmnModeler.createDiagram();
            // Обновить список схем в выпадающем меню
            await loadDiagramList();
            diagramNameInput.value = ''; // Очистка инпута с именем схемы

            console.log("Схема успешно удалена!");
        } catch (err) {
            console.error("Ошибка при удалении схемы:", err);
            alert("Не удалось удалить схему.");
        }
    });
}


// Слушатель события изменения выпадающего списка
if (diagramSelect) {
    diagramSelect.addEventListener('change', async (e) => {
        const id = e.target.value;

        if (!id) return; // Если выбрана заглушка — ничего не делаем

        try {
            const response = await fetch(`/api/process/${id}`);
            if (!response.ok) throw new Error('Ошибка получения схемы');

            const process = await response.json();

            await loadDiagram(process.bpmnXml);

            diagramNameInput.value = process.name; // Подставляние имени

        } catch (error) {
            console.error('Ошибка загрузки схемы:', error);
            alert("Не удалось загрузить схему с сервера.");
        }
    });
}

// Инициализация списка при старте страницы
document.addEventListener('DOMContentLoaded', () => {
    loadDiagramList();
});

// ======================
// Валидация шлюзов
// ======================

let isHighlighting = false;

const GATEWAY_ERROR_COLOR = {
    stroke: '#E67E22',
    fill: '#FDEBD0'
};

function highlightInvalidGateways() {
    if (isHighlighting) return;
    isHighlighting = true;

    try {
        const results = validateAllGateways(elementRegistry);

        elementRegistry.filter(el =>
            el.businessObject && el.businessObject.$instanceOf('bpmn:Gateway')
        ).forEach(el => {
            applyElementColor(el);
        });

        results.forEach(({ element, errors }) => {
            modeling.setColor(element, GATEWAY_ERROR_COLOR);
            const gfx = elementRegistry.getGraphics(element);
            if (gfx) gfx.setAttribute('title', errors.join('\n'));
        });
    } catch (err) {
        console.error("Ошибка при валидации шлюзов:", err);
    } finally {
        isHighlighting = false;
    }
}

let highlightTimeout;

bpmnModeler.on('commandStack.changed', () => {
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
// HTML-Палитра (Клик-клик и Drag&Drop)
// ======================

function initPalette() {
    const modeler = window.bpmnModeler;
    if (!modeler) return console.error('BPMN Modeler не найден');

    const elementFactory = modeler.get('elementFactory');
    const create = modeler.get('create');
    const canvas = modeler.get('canvas');

    const paletteItems = document.querySelectorAll('.palette-item');

    let pendingItem = null;
    let pendingType = null;
    let pendingOptions = null;
    let lastDataRole = null;
    let lastMultipleEventIsParallel = null;
    let lastNonInterrupting = null;

    function resetPending() {
        if (pendingItem) pendingItem.classList.remove('active');
        pendingItem = null;
        pendingType = null;
        pendingOptions = null;
        lastDataRole = null;
        lastMultipleEventIsParallel = null;
        lastNonInterrupting = null;
        document.body.classList.remove('bpmn-placement-mode');
    }

    function enterPlacementMode(item, type, options) {
        if (pendingItem === item) return resetPending();
        resetPending();
        pendingItem = item;
        pendingType = type;
        pendingOptions = options || {};
        item.classList.add('active');
        document.body.classList.add('bpmn-placement-mode');
    }

    function buildOptions(item) {
        const type = item.dataset.element;
        const eventDefinitionType = item.dataset.eventDefinition;
        const options = { type };

        if (eventDefinitionType) options.eventDefinitionType = eventDefinitionType;

        if (type === 'bpmn:SubProcess') {
            if (item.dataset.isExpanded === 'true') {
                options.isExpanded = true;
                options.width = 350;
                options.height = 200;
            } else if (item.dataset.isExpanded === 'false') {
                options.isExpanded = false;
                options.width = 100;
                options.height = 80;
            }
            if (item.dataset.triggeredByEvent === 'true') {
                options.triggeredByEvent = true;
                options.isExpanded = false;
            }
        }

        const marker = item.dataset.marker;
        if (marker) options.marker = marker;

        if (type === 'bpmn:EventBasedGateway' && item.dataset.instantiate === 'true') {
            options.instantiate = true;
            options.eventGatewayType = item.dataset.eventGatewayType || 'Exclusive';
        }

        if (item.dataset.isCollection === 'true') {
            options.isCollection = true;
        }

        if (item.dataset.dataRole) {
            options.dataRole = item.dataset.dataRole;
        }

        // Непрерывающие события
        if (item.dataset.cancelActivity === 'false') {
            options.cancelActivity = false;
            options.nonInterrupting = true;
        } else if (item.dataset.cancelActivity === 'true') {
            options.cancelActivity = true;
        }

        if (item.dataset.isInterrupting === 'false') {
            options.isInterrupting = false;
            options.nonInterrupting = true;
        } else if (item.dataset.isInterrupting === 'true') {
            options.isInterrupting = true;
        }

        return options;
    }

    function isMultipleMarker(eventDefinitionType) {
        return MULTIPLE_EVENT_MARKERS.includes(eventDefinitionType);
    }

    /**
     * Параллельное составное допустимо только для catching-событий.
     */
    function isParallelAllowedForType(type) {
        return type === 'bpmn:StartEvent' ||
            type === 'bpmn:IntermediateCatchEvent' ||
            type === 'bpmn:BoundaryEvent';
    }

    function createShape(options) {
        let businessObject = null;

        // Составные события: создаём обычное событие с несколькими
        // стандартными EventDefinition (без MultipleEventDefinition).
        if (options.eventDefinitionType && isMultipleMarker(options.eventDefinitionType)) {
            const wantsParallel = options.eventDefinitionType === 'bpmn:ParallelMultipleEventDefinition';
            const isParallel = wantsParallel && isParallelAllowedForType(options.type);
            businessObject = createMultipleEventBusinessObject(options.type, isParallel);
        }

        if (options.type === 'bpmn:EventBasedGateway' && options.instantiate) {
            businessObject = moddle.create('bpmn:EventBasedGateway', {
                instantiate: true,
                eventGatewayType: options.eventGatewayType
            });
        }

        if (options.type === 'bpmn:SubProcess' && options.triggeredByEvent) {
            businessObject = moddle.create('bpmn:SubProcess', {
                triggeredByEvent: true,
                isExpanded: false
            });
        }

        if (options.marker) {
            businessObject = moddle.create(options.type, {});
            switch (options.marker) {
                case 'loop':
                    businessObject.loopCharacteristics = moddle.create('bpmn:StandardLoopCharacteristics');
                    break;
                case 'parallel-mi':
                    businessObject.loopCharacteristics = moddle.create('bpmn:MultiInstanceLoopCharacteristics', { isSequential: false });
                    break;
                case 'sequential-mi':
                    businessObject.loopCharacteristics = moddle.create('bpmn:MultiInstanceLoopCharacteristics', { isSequential: true });
                    break;
                case 'compensation':
                    businessObject.isForCompensation = true;
                    break;
                case 'ad-hoc':
                    businessObject = moddle.create('bpmn:SubProcess', { isAdHoc: true });
                    break;
            }
        }

        if (options.type === 'bpmn:DataObjectReference') {
            const dataObject = moddle.create('bpmn:DataObject', {
                isCollection: !!options.isCollection
            });
            businessObject = moddle.create('bpmn:DataObjectReference', {
                dataObjectRef: dataObject
            });

            if (options.dataRole) {
                businessObject.documentation = [
                    moddle.create('bpmn:Documentation', { text: `dataRole:${options.dataRole}` })
                ];
            }
        }

        if (options.type === 'bpmn:DataStoreReference') {
            const dataStore = moddle.create('bpmn:DataStore', {});
            businessObject = moddle.create('bpmn:DataStoreReference', {
                dataStoreRef: dataStore
            });
        }

        // Непрерывающие события: устанавливаем соответствующие атрибуты
        if (options.type === 'bpmn:BoundaryEvent' && options.nonInterrupting) {
            if (!businessObject) {
                businessObject = moddle.create('bpmn:BoundaryEvent', {});
            }
            businessObject.cancelActivity = false;
        }

        if (options.type === 'bpmn:StartEvent' && options.nonInterrupting) {
            if (!businessObject) {
                businessObject = moddle.create('bpmn:StartEvent', {});
            }
            businessObject.isInterrupting = false;
        }

        // Параллельное составное
        if (businessObject && businessObject.parallelMultiple === true &&
            (businessObject.$instanceOf('bpmn:IntermediateThrowEvent') ||
                businessObject.$instanceOf('bpmn:EndEvent'))) {
            businessObject.parallelMultiple = false;
        }

        if (businessObject) {
            return elementFactory.createShape({
                type: businessObject.$type,
                businessObject: businessObject,
                isExpanded: options.isExpanded
            });
        }

        return elementFactory.createShape(options);
    }

    function onCanvasClick(event) {
        if (!pendingType) return;

        const target = event.target;
        if (target.closest && target.closest('.djs-palette, .djs-context-pad, .djs-overlay')) return;

        const canvasContainer = canvas.getContainer();
        if (!canvasContainer.contains(target)) return;

        const rect = canvasContainer.getBoundingClientRect();
        const clientX = event.clientX - rect.left;
        const clientY = event.clientY - rect.top;

        const rootElement = canvas.getRootElement();
        const viewbox = canvas.viewbox();
        const position = {
            x: clientX / viewbox.scale + viewbox.x,
            y: clientY / viewbox.scale + viewbox.y
        };

        const shape = createShape(pendingOptions);
        const offsetX = (shape.width || 100) / 2;
        const offsetY = (shape.height || 80) / 2;

        try {
            const created = modeling.createShape(shape, { x: position.x - offsetX, y: position.y - offsetY }, rootElement);

            if (pendingOptions.dataRole && created) {
                addDataRoleOverlay(created, pendingOptions.dataRole);
            }

            if (pendingOptions.triggeredByEvent && created) {
                modeling.toggleCollapse(created);
            }

            if (pendingOptions.nonInterrupting && created) {
                refreshEventGraphics(created);
            }
        } catch (err) {
            console.error('Ошибка создания элемента по клику:', err);
        }

        resetPending();
    }

    paletteItems.forEach(item => {
        const type = item.dataset.element;
        if (!type) return;

        let downX = 0, downY = 0, moved = false;
        let dragStarted = false;

        item.addEventListener('mousedown', e => {
            if (e.button !== 0) return;
            downX = e.clientX;
            downY = e.clientY;
            moved = false;
            dragStarted = false;

            const onMove = ev => {
                if (dragStarted) return;
                if (Math.abs(ev.clientX - downX) > 4 || Math.abs(ev.clientY - downY) > 4) {
                    moved = true;
                    dragStarted = true;
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);

                    resetPending();

                    try {
                        const options = buildOptions(item);
                        lastDataRole = options.dataRole || null;
                        if (options.eventDefinitionType && isMultipleMarker(options.eventDefinitionType)) {
                            const wantsParallel = options.eventDefinitionType === 'bpmn:ParallelMultipleEventDefinition';
                            lastMultipleEventIsParallel = wantsParallel && isParallelAllowedForType(options.type);
                        }
                        lastNonInterrupting = options.nonInterrupting || null;
                        const shape = createShape(options);
                        create.start(ev, shape);
                    } catch (err) {
                        console.error('Ошибка создания элемента:', err);
                    }
                }
            };

            const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
            };

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });

        item.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            if (moved) { moved = false; return; }
            enterPlacementMode(item, type, buildOptions(item));
        });
    });

    bpmnModeler.on('shape.added', (event) => {
        const el = event.element;
        if (!el || !el.businessObject) return;

        if (el.businessObject.$instanceOf('bpmn:DataObjectReference') && lastDataRole) {
            addDataRoleOverlay(el, lastDataRole);
            lastDataRole = null;
        }

        if (lastNonInterrupting) {
            refreshEventGraphics(el);
            lastNonInterrupting = null;
        }

        if (lastMultipleEventIsParallel !== null &&
            el.businessObject.$instanceOf('bpmn:Event') &&
            (!el.businessObject.eventDefinitions || el.businessObject.eventDefinitions.length === 0)) {
            lastMultipleEventIsParallel = null;
        }

        // Пунктирные рамки для всех событий
        if (el.businessObject.$instanceOf('bpmn:BoundaryEvent') ||
            el.businessObject.$instanceOf('bpmn:StartEvent')) {
            refreshEventGraphics(el);
        }
    });

    const canvasContainer = canvas.getContainer();
    canvasContainer.addEventListener('click', onCanvasClick);

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') resetPending();
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPalette);
} else {
    initPalette();
}