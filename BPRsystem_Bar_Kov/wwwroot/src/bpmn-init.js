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
                console.error("Ошибка сервера:", errorText);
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
        
        // Очищаем список (оставляем только первую заглушку)
        diagramSelect.innerHTML = '<option value="">-- Загрузить сохраненную схему --</option>';
        
        // Заполняем список
        list.forEach(item => {
            const option = document.createElement('option');
            option.value = item.id;
            // Форматируем дату для красоты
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
            
            // Загружаем XML в редактор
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
