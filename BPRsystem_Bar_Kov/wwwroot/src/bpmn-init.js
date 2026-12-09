import BpmnModeler from 'bpmn-js/lib/Modeler';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css';

import bprDescriptor from './bpr-descriptor.json';
import { validateAllGateways, validateGateway } from './bpmn-gateway-rules.js';

// Инициализация BPMN Modeler (Убрали CustomPaletteModule, так как у нас HTML-палитра)
const bpmnModeler = new BpmnModeler({
    container: '#bpmn-container',
    moddleExtensions: {
        bpr: bprDescriptor
    }
});

window.bpmnModeler = bpmnModeler;

// Получаем сервисы
const modeling = bpmnModeler.get('modeling');
const moddle = bpmnModeler.get('moddle');
const elementRegistry = bpmnModeler.get('elementRegistry');
const propertiesContent = document.getElementById('bpmn-properties-content');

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
    if (bo.$instanceOf('bpmn:DataObjectReference') || bo.$instanceOf('bpmn:DataStoreReference') || bo.$instanceOf('bpmn:TextAnnotation')) return BPMN_COLORS.data;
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

// Раскраска
bpmnModeler.on('shape.added', event => setTimeout(() => applyElementColor(event.element), 0));
bpmnModeler.on('connection.added', event => setTimeout(() => applyElementColor(event.element), 0));
bpmnModeler.on('import.done', () => applyAllColors());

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

function renderProperties(element) {
    propertiesContent.innerHTML = '';

    if (!element || element.labelTarget) {
        propertiesContent.textContent = 'Выберите элемент диаграммы.';
        return;
    }

    const businessObject = element.businessObject;

    // BPMN Section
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

    // BPR Section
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

    // Валидация в панели свойств (оранжевая)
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
        setTimeout(() => applyAllColors(), 50);
        console.log('BPMN-редактор инициализирован!');
    } catch (error) {
        console.error('Ошибка создания BPMN-диаграммы:', error);
    }
}

initializeBpmn();

// ======================
// Сохранение схемы
// ======================
const saveBtn = document.getElementById('save-btn');
if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
        try {
            const { xml } = await bpmnModeler.saveXML({ format: true });
            const data = { name: "Схема " + new Date().toLocaleTimeString(), xml: xml };
            const response = await fetch('/api/process/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            if (response.ok) {
                const result = await response.json();
                alert(`Успех! Схема сохранена с ID: ${result.id}`);
                if (typeof loadDiagramList === 'function') await loadDiagramList();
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

// ======================
// ЗАГРУЗКА СХЕМ ИЗ БАЗЫ ДАННЫХ
// ======================

const diagramSelect = document.getElementById('diagram-select');

// 1. Функция загрузки списка схем
async function loadDiagramList() {
    if (!diagramSelect) return;

    try {
        const response = await fetch('/api/process/list');
        if (!response.ok) throw new Error('Ошибка загрузки списка');

        const list = await response.json();

        // Очищаем список (оставляем только первую заглушку)
        diagramSelect.innerHTML = '<option value="">-- Загрузить сохраненную схему --</option>';

        // Заполняем список
        list.forEach(item => {
            const option = document.createElement('option');
            option.value = item.id;
            // Форматируем дату для красоты
            const date = new Date(item.createdAt).toLocaleString();
            option.textContent = `${item.name} (${date})`;
            diagramSelect.appendChild(option);
        });
    } catch (error) {
        console.error('Ошибка получения списка схем:', error);
    }
}

// 2. Функция загрузки конкретной схемы на холст
async function loadDiagram(xml) {
    try {
        await bpmnModeler.importXML(xml);

        // Принудительно применяем раскраску после загрузки (с небольшой задержкой)
        setTimeout(() => {
            applyAllColors();
        }, 50);

        console.log("Схема успешно загружена!");
    } catch (err) {
        console.error("Ошибка при импорте схемы:", err);
        alert("Не удалось загрузить схему (возможно, поврежден XML).");
    }
}

// 3. Слушатель события изменения выпадающего списка
if (diagramSelect) {
    diagramSelect.addEventListener('change', async (e) => {
        const id = e.target.value;
        if (!id) return; // Если выбрана заглушка — ничего не делаем

        try {
            const response = await fetch(`/api/process/${id}`);
            if (!response.ok) throw new Error('Ошибка получения схемы');

            const process = await response.json();

            // Загружаем XML в редактор
            await loadDiagram(process.bpmnXml);

        } catch (error) {
            console.error('Ошибка загрузки схемы:', error);
            alert("Не удалось загрузить схему с сервера.");
        }
    });
}

// 4. Инициализация списка при старте страницы
document.addEventListener('DOMContentLoaded', () => {
    loadDiagramList();
});

// ======================
// Валидация шлюзов (оранжевая)
// ======================

let isHighlighting = false; // Флаг

const GATEWAY_ERROR_COLOR = {
    stroke: '#E67E22',   // Оранжевая обводка
    fill: '#FDEBD0'      // Светло-оранжевая заливка
};

function highlightInvalidGateways() {
    // Если функция уже работает — выходим, чтобы не было бесконечного цикла
    if (isHighlighting) return;
    isHighlighting = true;

    try {
        const results = validateAllGateways(elementRegistry);

        // Сброс (перебор только шлюзов)
        elementRegistry.filter(el =>
            el.businessObject && el.businessObject.$instanceOf('bpmn:Gateway')
        ).forEach(el => {
            applyElementColor(el);
        });

        // Подсветка ошибок
        results.forEach(({ element, errors }) => {
            modeling.setColor(element, GATEWAY_ERROR_COLOR);
            const gfx = elementRegistry.getGraphics(element);
            if (gfx) gfx.setAttribute('title', errors.join('\n'));
        });
    } catch (err) {
        console.error("Ошибка при валидации шлюзов:", err);
    } finally {
        // Снимаем флаг в любом случае
        isHighlighting = false;
    }
}

// Вместо прямого вызова, создаем обертку
let highlightTimeout;

bpmnModeler.on('commandStack.changed', () => {
    clearTimeout(highlightTimeout); // Отменяем предыдущий таймер
    highlightTimeout = setTimeout(() => {
        highlightInvalidGateways();
    }, 300); // Ждем 300 мс тишины
});
bpmnModeler.on('import.done', () => {
    clearTimeout(highlightTimeout);
    highlightTimeout = setTimeout(() => {
        highlightInvalidGateways();
    }, 300);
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
    const modeling = modeler.get('modeling');

    const paletteItems = document.querySelectorAll('.palette-item');

    let pendingItem = null;
    let pendingType = null;
    let pendingOptions = null;

    function resetPending() {
        if (pendingItem) pendingItem.classList.remove('active');
        pendingItem = null;
        pendingType = null;
        pendingOptions = null;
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
            options.isExpanded = true;
            options.width = 350;
            options.height = 200;
        }

        // Поддержка стартовых Event-Based шлюзов
        if (type === 'bpmn:EventBasedGateway' && item.dataset.instantiate === 'true') {
            options.instantiate = true;
            options.eventGatewayType = item.dataset.eventGatewayType || 'Exclusive';
        }

        return options;
    }

    // Функция создания фигуры (с учетом стартовых шлюзов)
    function createShape(options) {
        if (options.type === 'bpmn:EventBasedGateway' && options.instantiate) {
            const businessObject = moddle.create('bpmn:EventBasedGateway', {
                instantiate: true,
                eventGatewayType: options.eventGatewayType
            });
            return elementFactory.createShape({ type: options.type, businessObject });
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
            modeling.createShape(shape, { x: position.x - offsetX, y: position.y - offsetY }, rootElement);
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
                        const shape = createShape(buildOptions(item));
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

    const canvasContainer = canvas.getContainer();
    canvasContainer.addEventListener('click', onCanvasClick);

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') resetPending();
    });
}

// Надежная инициализация палитры
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPalette);
} else {
    initPalette();
}