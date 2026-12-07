import BpmnModeler from 'bpmn-js/lib/Modeler';

import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css';

import bprDescriptor from './bpr-descriptor.json';
import CustomPaletteProvider from './custom-palette';

// Инициализация custom-palette
const CustomPaletteModule = {
    __init__: ['customPaletteProvider'],

    customPaletteProvider: [
        'type',
        CustomPaletteProvider
    ]
};

// Инициализация BPMN Modeler
const bpmnModeler = new BpmnModeler({
    container: '#bpmn-container',


    additionalModules: [
        CustomPaletteModule
    ],

    moddleExtensions: {
        bpr: bprDescriptor
    }
});

window.bpmnModeler = bpmnModeler;

// Получаем необходимые сервисы
const modeling = bpmnModeler.get('modeling');
const moddle = bpmnModeler.get('moddle');
const elementRegistry = bpmnModeler.get('elementRegistry');
const propertiesContent = document.getElementById(
    'bpmn-properties-content'
);

// ======================
// Автоматическая раскраска по типу
// ======================

const BPMN_COLORS = {
    events: {
        fill: '#D5F5E3',
        stroke: '#239B56'
    },
    activities: {
        fill: '#D6EAF8',
        stroke: '#2874A6'
    },
    gateways: {
        fill: '#FCF3CF',
        stroke: '#D4AC0D'
    },
    data: {
        fill: '#E8DAEF',
        stroke: '#884EA0'
    },
    flows: {
        stroke: '#566573'
    }
};

function getElementColor(element) {
    if (!element || !element.businessObject || element.labelTarget) {
        return null;
    }

    const bo = element.businessObject;

    if (bo.$instanceOf('bpmn:Event')) {
        return BPMN_COLORS.events;
    }

    if (bo.$instanceOf('bpmn:Activity')) {
        return BPMN_COLORS.activities;
    }

    if (bo.$instanceOf('bpmn:Gateway')) {
        return BPMN_COLORS.gateways;
    }

    if (
        bo.$instanceOf('bpmn:DataObjectReference') ||
        bo.$instanceOf('bpmn:DataStoreReference') ||
        bo.$instanceOf('bpmn:TextAnnotation')
    ) {
        return BPMN_COLORS.data;
    }

    if (
        bo.$instanceOf('bpmn:SequenceFlow') ||
        bo.$instanceOf('bpmn:MessageFlow')
    ) {
        return BPMN_COLORS.flows;
    }

    return null;
}

function applyElementColor(element) {
    const colors = getElementColor(element);

    if (colors) {
        modeling.setColor(element, colors);
    }
}

function applyAllColors() {
    elementRegistry.forEach(element => {
        applyElementColor(element);
    });
}

// Раскраска новых фигур (с небольшой задержкой)
bpmnModeler.on('shape.added', event => {
    setTimeout(() => {
        applyElementColor(event.element);
    }, 0);
});

// Раскраска новых соединений
bpmnModeler.on('connection.added', event => {
    setTimeout(() => {
        applyElementColor(event.element);
    }, 0);
});

// Раскраска после импорта диаграммы
bpmnModeler.on('import.done', () => {
    applyAllColors();
});

// ======================
// Остальной код
// ======================

// Проверка типа BPMN-элемента
function isType(element, type) {
    return element && element.businessObject.$instanceOf(type);
}

// Создание поля ввода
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

// Сохранение BPR-свойства
function updateBprProperty(element, key, value) {
    const properties = {};

    properties[key] = value === '' ? undefined : value;

    modeling.updateProperties(element, properties);
}

// Сохранение стандартного названия
function updateElementName(element, value) {
    modeling.updateLabel(element, value);
}

// Сохранение документации
function updateDocumentation(element, value) {
    const documentation = value.trim()
        ? [
            moddle.create('bpmn:Documentation', {
                text: value
            })
        ]
        : [];

    modeling.updateProperties(element, {
        documentation
    });
}

// Получение документации
function getDocumentation(element) {
    const docs = element.businessObject.documentation || [];

    return docs.map(doc => doc.text || '').join('\n');
}

// Создание панели
function renderProperties(element) {
    propertiesContent.innerHTML = '';

    if (!element || element.labelTarget) {
        propertiesContent.textContent =
            'Выберите элемент диаграммы.';
        return;
    }

    const businessObject = element.businessObject;

    // Стандартные BPMN-свойства
    const bpmnSection = document.createElement('div');

    const bpmnTitle = document.createElement('h5');
    bpmnTitle.textContent = 'BPMN';
    bpmnSection.appendChild(bpmnTitle);

    // Идентификатор
    const idField = createField(
        'Идентификатор',
        'id',
        businessObject.id
    );

    idField.input.disabled = true;
    bpmnSection.appendChild(idField.wrapper);

    // Название
    const nameField = createField(
        'Название',
        'name',
        businessObject.name
    );

    nameField.input.addEventListener('change', () => {
        updateElementName(element, nameField.input.value);
    });

    bpmnSection.appendChild(nameField.wrapper);

    // Документация
    const descriptionField = createField(
        'Описание',
        'documentation',
        getDocumentation(element)
    );

    descriptionField.input.addEventListener('change', () => {
        updateDocumentation(
            element,
            descriptionField.input.value
        );
    });

    bpmnSection.appendChild(descriptionField.wrapper);

    propertiesContent.appendChild(bpmnSection);

    // BPR-параметры
    const bprSection = document.createElement('div');
    bprSection.className = 'bpr-section';

    const bprTitle = document.createElement('h5');
    bprTitle.textContent = 'Параметры BPR';

    bprSection.appendChild(bprTitle);

    const fields = [];

    function addBprField(label, key, type = 'number') {
        const field = createField(
            label,
            key,
            businessObject[key],
            type
        );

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

            if (
                key === 'successProbability' ||
                key === 'transitionProbability'
            ) {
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

    // Задачи и подпроцессы
    if (isType(element, 'bpmn:Activity')) {
        addBprField('Длительность (мин.)', 'duration');
        addBprField('Стоимость (руб.)', 'cost');
        addBprField('Количество исполнителей', 'resourceCount');

        addBprField(
            'Роль исполнителя',
            'resourceRole',
            'text'
        );

        addBprField(
            'Вероятность успешного выполнения (%)',
            'successProbability'
        );
    }

    // События
    if (isType(element, 'bpmn:Event')) {
        addBprField('Время ожидания (мин.)', 'waitingTime');
    }

    // Потоки управления
    if (isType(element, 'bpmn:SequenceFlow')) {
        addBprField(
            'Вероятность перехода (%)',
            'transitionProbability'
        );
    }

    if (fields.length === 0) {
        const message = document.createElement('p');
        message.className = 'text-muted';
        message.textContent =
            'Для этого типа элемента дополнительных BPR-параметров пока нет.';

        bprSection.appendChild(message);
    }

    propertiesContent.appendChild(bprSection);
}

// Реакция на выбор элемента
bpmnModeler.on('selection.changed', event => {
    const selectedElement = event.newSelection[0];

    renderProperties(selectedElement);
});

// Начальная диаграмма
async function initializeBpmn() {
    try {
        await bpmnModeler.createDiagram();

        // Небольшая задержка, чтобы стартовый элемент успел отрисоваться
        setTimeout(() => {
            applyAllColors();
        }, 50);

        console.log('BPMN-редактор успешно инициализирован!');
    } catch (error) {
        console.error(
            'Ошибка создания BPMN-диаграммы:',
            error
        );
    }
}

initializeBpmn();


// Сохранение схемы в базу данных
const saveBtn = document.getElementById('save-btn');

if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
        try {
            // 1. Получаем XML из редактора
            const { xml } = await bpmnModeler.saveXML({ format: true });

            // 2. Формируем данные для отправки
            const data = {
                name: "Схема " + new Date().toLocaleTimeString(),
                xml: xml
            };

            // 3. Отправляем POST-запрос на наш C# контроллер
            const response = await fetch('/api/process/save', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(data)
            });

            // 4. Обрабатываем ответ
            if (response.ok) {
                const result = await response.json();
                // Обратите внимание: в C# вы возвращаете { Message = "...", Id = ... }
                // Значит, в result будут свойства message и id (с маленькой буквы в JSON)
                alert(`Успех! Схема сохранена с ID: ${result.id}`);
                await loadDiagramList();
                console.log("Ответ сервера:", result);
            } else {
                const errorText = await response.text();
                console.error("Ошибка сервера:", errorText);
                alert("Ошибка при сохранении: " + errorText);
            }
        } catch (err) {
            console.error('Ошибка при отправке:', err);
            alert("Произошла ошибка при отправке схемы.");
        }
    });
}
// ======================
// ОБРАБОТКА КЛИКОВ ПО HTML-ПАЛИТРЕ
// (drag&drop + режим "клик по палитре → клик по холсту")
// ======================

document.addEventListener('DOMContentLoaded', () => {
    const modeler = window.bpmnModeler;
    if (!modeler) {
        console.error('BPMN Modeler не найден');
        return;
    }

    const elementFactory = modeler.get('elementFactory');
    const create = modeler.get('create');
    const canvas = modeler.get('canvas');

    const paletteItems = document.querySelectorAll('.palette-item');

    // Текущий "отложенный" тип для режима клик-клик
    let pendingItem = null;   // DOM-элемент палитры
    let pendingType = null;   // bpmn:Task и т.п.
    let pendingOptions = null; // доп. опции (eventDefinitionType, isExpanded, ...)

    // Сброс режима "клик-клик"
    function resetPending() {
        if (pendingItem) {
            pendingItem.classList.remove('active');
        }
        pendingItem = null;
        pendingType = null;
        pendingOptions = null;
        document.body.classList.remove('bpmn-placement-mode');
    }

    // Вход в режим "клик-клик"
    function enterPlacementMode(item, type, options) {
        // Повторный клик по тому же пункту — выключаем режим
        if (pendingItem === item) {
            resetPending();
            return;
        }

        resetPending();

        pendingItem = item;
        pendingType = type;
        pendingOptions = options || {};
        item.classList.add('active');
        document.body.classList.add('bpmn-placement-mode');
    }

    // Собираем опции фигуры по data-атрибутам пункта палитры
    function buildOptions(item) {
        const type = item.dataset.element;
        const eventDefinitionType = item.dataset.eventDefinition;

        const options = { type };

        if (eventDefinitionType) {
            options.eventDefinitionType = eventDefinitionType;
        }

        if (type === 'bpmn:SubProcess') {
            options.isExpanded = true;
            options.width = 350;
            options.height = 200;
        }

        return options;
    }

    // Обработка клика по холсту в режиме "клик-клик"
    function onCanvasClick(event) {
        if (!pendingType) return;

        // Клик по самому холсту (не по фигуре/связи)
        const target = event.target;

        // Игнорируем клики по overlay-элементам bpmn-js (палитра, контекст и т.п.)
        if (target.closest && target.closest('.djs-palette, .djs-context-pad, .djs-overlay')) {
            return;
        }

        // Проверяем, что клик был именно по canvas-контейнеру
        const canvasContainer = canvas.getContainer();
        if (!canvasContainer.contains(target)) return;

        // Игнорируем клики по уже существующим фигурам/связям,
        // чтобы не создавать элементы "поверх" них
        const existingElement = modeler.get('elementRegistry').filter(
            el => el.id && el.businessObject && target.closest(`[data-element-id="${el.id}"]`)
        );

        // Получаем координаты клика в системе canvas
        const rect = canvasContainer.getBoundingClientRect();
        const clientX = event.clientX - rect.left;
        const clientY = event.clientY - rect.top;

        // Переводим экранные координаты в координаты диаграммы
        const rootElement = canvas.getRootElement();
        const position = {
            x: clientX + canvasContainer.scrollLeft,
            y: clientY + canvasContainer.scrollTop
        };

        // Компенсируем viewbox (зум/скролл)
        const viewbox = canvas.viewbox();
        position.x = position.x / viewbox.scale + viewbox.x;
        position.y = position.y / viewbox.scale + viewbox.y;

        // Центрируем фигуру в точке клика
        const shape = elementFactory.createShape(pendingOptions);

        const offsetX = (shape.width || 100) / 2;
        const offsetY = (shape.height || 80) / 2;

        try {
            modeling.createShape(
                shape,
                {
                    x: position.x - offsetX,
                    y: position.y - offsetY
                },
                rootElement
            );
        } catch (err) {
            console.error('Ошибка создания элемента по клику:', err);
        }

        // После создания выходим из режима (если не нужен "мультирежим")
        resetPending();
    }

    // Навешиваем обработчики на пункты палитры
    paletteItems.forEach(item => {
        const type = item.dataset.element;
        if (!type) return;

        // mousedown — drag&drop (как было)
        item.addEventListener('mousedown', function (e) {
            // Если мы в режиме клик-клик — не начинаем drag
            if (pendingType) return;

            e.preventDefault();

            const options = buildOptions(item);

            try {
                const shape = elementFactory.createShape(options);
                create.start(e, shape);
            } catch (err) {
                console.error('Ошибка создания элемента:', err);
            }
        });

        // click — режим "клик-клик"
        // Отличаем клик от drag: если был mousedown+mousemove+up,
        // то click всё равно сработает, но браузер вызовет его и после drag.
        // Поэтому клик обрабатываем только если пользователь не двигал мышь.
        let downX = 0, downY = 0, moved = false;

        item.addEventListener('mousedown', e => {
            downX = e.clientX;
            downY = e.clientY;
            moved = false;
        });

        item.addEventListener('mousemove', e => {
            if (Math.abs(e.clientX - downX) > 3 || Math.abs(e.clientY - downY) > 3) {
                moved = true;
            }
        });

        item.addEventListener('click', e => {
            if (moved) return; // это был drag, а не клик
            e.preventDefault();

            const options = buildOptions(item);
            enterPlacementMode(item, type, options);
        });
    });

    // Клик по холсту создаёт фигуру
    const canvasContainer = canvas.getContainer();
    canvasContainer.addEventListener('click', onCanvasClick);

    // Выход из режима по Esc
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            resetPending();
        }
    });
});