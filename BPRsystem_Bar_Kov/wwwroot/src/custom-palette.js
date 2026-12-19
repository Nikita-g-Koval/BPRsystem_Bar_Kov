export default function CustomPaletteProvider(
    palette,
    create,
    elementFactory,
    translate,
    moddle,
    handTool,
    lassoTool,
    spaceTool,
    globalConnect,
    commandStack
) {
    this.create = create;
    this.elementFactory = elementFactory;
    this.translate = translate;
    this.moddle = moddle;
    this.handTool = handTool;
    this.lassoTool = lassoTool;
    this.spaceTool = spaceTool;
    this.globalConnect = globalConnect;
    this.commandStack = commandStack;

    palette.registerProvider(this);

    let attempts = 0;
    const tryBuild = () => {
        const container = document.getElementById('bpmn-container');
        if (container) {
            buildCustomPalette(this, container);
        } else if (attempts++ < 50) {
            setTimeout(tryBuild, 50);
        }
    };
    setTimeout(tryBuild, 0);
}

CustomPaletteProvider.$inject = [
    'palette',
    'create',
    'elementFactory',
    'translate',
    'moddle',
    'handTool',
    'lassoTool',
    'spaceTool',
    'globalConnect',
    'commandStack'
];

CustomPaletteProvider.prototype.getPaletteEntries = function () {
    return {};
};

// ======================
// Цвета по группам
// ======================

const GROUP_COLORS = {
    events: '#239B56',
    activities: '#2874A6',
    gateways: '#D4AC0D',
    data: '#884EA0',
    collaboration: '#566573'
};

// ======================
// Кастомная боковая панель
// ======================

function buildCustomPalette(provider, canvasContainer) {
    if (document.getElementById('custom-bpmn-sidebar')) return;

    const stdPalette = document.querySelector('.djs-palette');
    if (stdPalette) stdPalette.style.display = 'none';

    const sidebar = document.createElement('div');
    sidebar.id = 'custom-bpmn-sidebar';
    sidebar.className = 'custom-bpmn-sidebar';

    const toolsCol = document.createElement('div');
    toolsCol.className = 'custom-sidebar-tools';
    sidebar.appendChild(toolsCol);

    const groupsCol = document.createElement('div');
    groupsCol.className = 'custom-sidebar-groups';
    sidebar.appendChild(groupsCol);

    const tools = [
        { icon: 'bpmn-icon-hand-tool', title: 'Рука (панорамирование) H', action: (e) => provider.handTool.activateHand(e) },
        { icon: 'bpmn-icon-lasso-tool', title: 'Лассо (выделение) L', action: (e) => provider.lassoTool.activateSelection(e) },
        { icon: 'bpmn-icon-space-tool', title: 'Перемещение холста S', action: (e) => provider.spaceTool.activateSelection(e) },
        { icon: 'bpmn-icon-connection-multi', title: 'Глобальная связь C', action: (e) => provider.globalConnect.toggle(e) }
    ];

    tools.forEach(t => {
        const btn = document.createElement('button');
        btn.className = 'custom-tool-btn';
        btn.title = provider.translate(t.title);
        btn.innerHTML = `<span class="bpmn-icon ${t.icon}"></span>`;
        btn.addEventListener('click', (e) => t.action(e));
        toolsCol.appendChild(btn);
    });


    const groups = [
        {
            name: 'СОБЫТИЯ',
            colorKey: 'events',
            items: [
                { icon: 'bpmn-icon-start-event-none', label: 'Начало', create: (e) => createElement(provider, e, 'bpmn:StartEvent') },
                { icon: 'bpmn-icon-intermediate-event-catch-timer', label: 'Таймер (промежуточный)', create: (e) => createElement(provider, e, 'bpmn:IntermediateCatchEvent', { eventDefinitionType: 'bpmn:TimerEventDefinition' }) },
                { icon: 'bpmn-icon-intermediate-event-throw-message', label: 'Отправка сообщения', create: (e) => createElement(provider, e, 'bpmn:IntermediateThrowEvent', { eventDefinitionType: 'bpmn:MessageEventDefinition' }) },
                { icon: 'bpmn-icon-end-event-none', label: 'Конец', create: (e) => createElement(provider, e, 'bpmn:EndEvent') }
            ]
        },
        {
            name: 'ЗАДАЧИ',
            colorKey: 'activities',
            items: [
                { icon: 'bpmn-icon-task', label: 'Обычная', create: (e) => createElement(provider, e, 'bpmn:Task') },
                { icon: 'bpmn-icon-user-task', label: 'Пользовательская', create: (e) => createElement(provider, e, 'bpmn:UserTask') },
                { icon: 'bpmn-icon-service-task', label: 'Сервисная', create: (e) => createElement(provider, e, 'bpmn:ServiceTask') },
                { icon: 'bpmn-icon-script-task', label: 'Скриптовая', create: (e) => createElement(provider, e, 'bpmn:ScriptTask') },
                { icon: 'bpmn-icon-manual-task', label: 'Ручная', create: (e) => createElement(provider, e, 'bpmn:ManualTask') },
                { icon: 'bpmn-icon-subprocess-expanded', label: 'Развернутый подпроцесс', create: (e) => createElement(provider, e, 'bpmn:SubProcess', { isExpanded: true }) }
            ]
        },
        {
            name: 'ШЛЮЗЫ',
            colorKey: 'gateways',
            items: [
                { icon: 'bpmn-icon-gateway-xor', label: 'Эксклюзивный XOR', create: (e) => createElement(provider, e, 'bpmn:ExclusiveGateway') },
                { icon: 'bpmn-icon-gateway-parallel', label: 'Параллельный AND', create: (e) => createElement(provider, e, 'bpmn:ParallelGateway') },
                { icon: 'bpmn-icon-gateway-or', label: 'Инклюзивный OR', create: (e) => createElement(provider, e, 'bpmn:InclusiveGateway') },
                { icon: 'bpmn-icon-gateway-eventbased', label: 'Событийный', create: (e) => createElement(provider, e, 'bpmn:EventBasedGateway') }
            ]
        },
        {
            name: 'ДАННЫЕ',
            colorKey: 'data',
            items: [
                { icon: 'bpmn-icon-data-object', label: 'Объект данных', create: (e) => createElement(provider, e, 'bpmn:DataObjectReference') },
                { icon: 'bpmn-icon-data-store', label: 'Хранилище данных', create: (e) => createElement(provider, e, 'bpmn:DataStoreReference') },
                { icon: 'bpmn-icon-text-annotation', label: 'Текстовая аннотация', create: (e) => createElement(provider, e, 'bpmn:TextAnnotation') },
                { icon: 'bpmn-icon-group', label: 'Группа элементов', create: (e) => createElement(provider, e, 'bpmn:Group') }
            ]
        },
        {
            name: 'СОВМЕСТНАЯ РАБОТА',
            colorKey: 'collaboration',
            items: [
                { icon: 'bpmn-icon-participant', label: 'Пул (участник процесса)', create: (e) => createElement(provider, e, 'bpmn:Participant', { isExpanded: true }) }
            ]
        }
    ];

    groups.forEach(group => {
        const color = GROUP_COLORS[group.colorKey] || '#566573';

        const groupEl = document.createElement('div');
        groupEl.className = 'custom-group';

        const titleEl = document.createElement('div');
        titleEl.className = 'custom-group-title';
        titleEl.innerHTML = `<span class="custom-group-minus">−</span> ${group.name}`;
        groupEl.appendChild(titleEl);

        const entriesEl = document.createElement('div');
        entriesEl.className = 'custom-group-entries';

        group.items.forEach(item => {
            const entry = document.createElement('div');
            entry.className = 'custom-entry';
            entry.title = provider.translate(item.label);

            const iconWrap = document.createElement('span');
            iconWrap.className = 'custom-entry-icon';
            iconWrap.style.color = color;
            iconWrap.style.borderColor = color;
            iconWrap.innerHTML = `<span class="bpmn-icon ${item.icon}"></span>`;
            entry.appendChild(iconWrap);

            const labelEl = document.createElement('span');
            labelEl.className = 'custom-entry-label';
            labelEl.textContent = provider.translate(item.label);
            entry.appendChild(labelEl);

            entry.addEventListener('click', (e) => item.create(e));
            entry.addEventListener('dragstart', (e) => {
                e.preventDefault();
                item.create(e);
            });

            entriesEl.appendChild(entry);
        });

        groupEl.appendChild(entriesEl);
        groupsCol.appendChild(groupEl);
    });

    canvasContainer.parentElement.insertBefore(sidebar, canvasContainer);
}

// ======================
// Создание элемента
// ======================

function getRootScope(moddle, elementFactory) {
    try {
        const modeler = window.bpmnModeler;
        if (modeler) {
            const canvas = modeler.get('canvas');
            const root = canvas.getRootElement();
            if (root && root.businessObject) return root.businessObject;
        }
    } catch (e) {
    }
    return null;
}

function getDefinitions(moddle) {
    try {
        const modeler = window.bpmnModeler;
        if (modeler) {
            const canvas = modeler.get('canvas');
            const root = canvas.getRootElement();
            if (root && root.businessObject) {
                const bo = root.businessObject;
                if (bo.$type === 'bpmn:Definitions') return bo;
                if (bo.$parent && bo.$parent.$type === 'bpmn:Definitions') return bo.$parent;
                let p = bo.$parent;
                while (p && p.$type !== 'bpmn:Definitions') p = p.$parent;
                if (p) return p;
            }
        }
    } catch (e) {
    }
    return null;
}

function ensureDataObject(moddle, dataObject) {
    const rootBo = getRootScope(moddle);
    if (!rootBo) return;
    const processBo = rootBo.$type === 'bpmn:Process' ? rootBo :
        (rootBo.$parent && rootBo.$parent.$type === 'bpmn:Process' ? rootBo.$parent : null);
    if (!processBo) return;

    const flowElements = processBo.get('flowElements') || [];
    if (!flowElements.includes(dataObject)) {
        flowElements.push(dataObject);
        processBo.set('flowElements', flowElements);
    }
}

function ensureDataStore(moddle, dataStore) {
    const defs = getDefinitions(moddle);
    if (!defs) return;
    const rootElements = defs.get('rootElements') || [];
    if (!rootElements.includes(dataStore)) {
        rootElements.push(dataStore);
        defs.set('rootElements', rootElements);
    }
}
function createElement(provider, event, type, options = {}) {
    const { create, elementFactory, moddle } = provider;

    if (type === 'bpmn:Participant') {
        const shape = elementFactory.createParticipantShape({
            type: 'bpmn:Participant',
            isExpanded: options.isExpanded !== false
        });
        create.start(event, shape);
        return;
    }

    const shape = elementFactory.createShape({
        type,
        isExpanded: options.isExpanded
    });

    if (shape.businessObject) {
        if (options.eventDefinitionType) {
            const def = moddle.create(options.eventDefinitionType, {});
            shape.businessObject.set('eventDefinitions', [def]);
        }

        if (type === 'bpmn:DataObjectReference') {
            const dataObject = moddle.create('bpmn:DataObject', {
                isCollection: !!options.isCollection
            });
            const root = window.bpmnModeler?.get('canvas')?.getRootElement()?.businessObject;
            const processBo = root?.$type === 'bpmn:Process' ? root : root?.$parent;
            if (processBo && processBo.$type === 'bpmn:Process') {
                const flowElements = processBo.get('flowElements') || [];
                flowElements.push(dataObject);
                processBo.set('flowElements', flowElements);
            }
            shape.businessObject.set('dataObjectRef', dataObject);
        }

        if (type === 'bpmn:DataStoreReference') {
            const dataStore = moddle.create('bpmn:DataStore', {});
            const root = window.bpmnModeler?.get('canvas')?.getRootElement()?.businessObject;
            let defs = root;
            while (defs && defs.$type !== 'bpmn:Definitions') defs = defs.$parent;
            if (defs) {
                const rootElements = defs.get('rootElements') || [];
                rootElements.push(dataStore);
                defs.set('rootElements', rootElements);
            }
            shape.businessObject.set('dataStoreRef', dataStore);
        }
    }

    create.start(event, shape);
}