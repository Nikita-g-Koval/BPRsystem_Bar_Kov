export default function CustomPaletteProvider(
    palette,
    create,
    elementFactory,
    translate,
    moddle,
    handTool,
    lassoTool,
    spaceTool,
    globalConnect
) {
    this.create = create;
    this.elementFactory = elementFactory;
    this.translate = translate;
    this.moddle = moddle;
    this.handTool = handTool;
    this.lassoTool = lassoTool;
    this.spaceTool = spaceTool;
    this.globalConnect = globalConnect;

    palette.registerProvider(this);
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
    'globalConnect'
];

CustomPaletteProvider.prototype.getPaletteEntries = function () {
    const create = this.create;
    const elementFactory = this.elementFactory;
    const translate = this.translate;
    const moddle = this.moddle;
    const handTool = this.handTool;
    const lassoTool = this.lassoTool;
    const spaceTool = this.spaceTool;
    const globalConnect = this.globalConnect;

    // ======================
    // Фабрика действий палитры
    // ======================
    function createAction(type, icon, title, options = {}) {
        function createElement(event) {
            // --- Пул ---
            if (type === 'bpmn:Participant') {
                const shape = elementFactory.createParticipantShape({
                    type: 'bpmn:Participant',
                    isExpanded: options.isExpanded !== false
                });
                create.start(event, shape);
                return;
            }

            let businessObject = null;

            // --- События с eventDefinition ---
            if (options.eventDefinitionType) {
                businessObject = moddle.create(type, {});
                const def = moddle.create(options.eventDefinitionType, {});
                def.$parent = businessObject;
                businessObject.eventDefinitions = [def];
            }

            // --- DataObjectReference ---
            if (type === 'bpmn:DataObjectReference') {
                const dataObject = moddle.create('bpmn:DataObject', {
                    isCollection: !!options.isCollection
                });
                businessObject = moddle.create('bpmn:DataObjectReference', {
                    dataObjectRef: dataObject
                });
            }

            // --- DataStoreReference ---
            if (type === 'bpmn:DataStoreReference') {
                const dataStore = moddle.create('bpmn:DataStore', {});
                businessObject = moddle.create('bpmn:DataStoreReference', {
                    dataStoreRef: dataStore
                });
            }

            // --- Создание shape ---
            if (businessObject) {
                const shape = elementFactory.createShape({
                    type: businessObject.$type,
                    businessObject: businessObject,
                    isExpanded: options.isExpanded
                });
                create.start(event, shape);
            } else {
                const shape = elementFactory.createShape({
                    type,
                    isExpanded: options.isExpanded
                });
                create.start(event, shape);
            }
        }

        return {
            group: options.group || 'activity',
            className: icon,
            title: translate(title),
            action: {
                click: createElement,
                dragstart: createElement
            }
        };
    }

    // ======================
    // Записи палитры
    // ======================
    return {
        // ИНСТРУМЕНТЫ (group: 'tools') 
        'hand-tool': {
            group: 'tools',
            className: 'bpmn-icon-hand-tool',
            title: translate('Рука (панорамирование) H'),
            action: {
                click: function (event) {
                    handTool.activateHand(event);
                }
            }
        },

        'lasso-tool': {
            group: 'tools',
            className: 'bpmn-icon-lasso-tool',
            title: translate('Лассо (выделение) L'),
            action: {
                click: function (event) {
                    lassoTool.activateSelection(event);
                }
            }
        },

        'space-tool': {
            group: 'tools',
            className: 'bpmn-icon-space-tool',
            title: translate('Перемещение холста S'),
            action: {
                click: function (event) {
                    spaceTool.activateSelection(event);
                }
            }
        },

        'global-connect-tool': {
            group: 'tools',
            className: 'bpmn-icon-connection-multi',
            title: translate('Глобальная связь C'),
            action: {
                click: function (event) {
                    globalConnect.toggle(event);
                }
            }
        },

        'tool-separator': {
            group: 'tools',
            separator: true
        },

        // СОБЫТИЯ (group: 'event')
        'create.start-event': {
            ...createAction(
                'bpmn:StartEvent',
                'bpmn-icon-start-event-none',
                'Начальное событие'
            ),
            group: 'event'
        },

        'create.timer-event': {
            ...createAction(
                'bpmn:IntermediateCatchEvent',
                'bpmn-icon-intermediate-event-catch-timer',
                'Промежуточное событие — таймер',
                { eventDefinitionType: 'bpmn:TimerEventDefinition' }
            ),
            group: 'event'
        },

        'create.message-event': {
            ...createAction(
                'bpmn:IntermediateThrowEvent',
                'bpmn-icon-intermediate-event-throw-message',
                'Событие отправки сообщения',
                { eventDefinitionType: 'bpmn:MessageEventDefinition' }
            ),
            group: 'event'
        },

        'create.end-event': {
            ...createAction(
                'bpmn:EndEvent',
                'bpmn-icon-end-event-none',
                'Конечное событие'
            ),
            group: 'event'
        },

        'event-separator': {
            group: 'event',
            separator: true
        },

        // ЗАДАЧИ (group: 'activity')
        'create.task': createAction(
            'bpmn:Task',
            'bpmn-icon-task',
            'Обычная задача'
        ),

        'create.user-task': createAction(
            'bpmn:UserTask',
            'bpmn-icon-user-task',
            'Пользовательская задача'
        ),

        'create.service-task': createAction(
            'bpmn:ServiceTask',
            'bpmn-icon-service-task',
            'Сервисная задача'
        ),

        'create.script-task': createAction(
            'bpmn:ScriptTask',
            'bpmn-icon-script-task',
            'Скриптовая задача'
        ),

        'create.manual-task': createAction(
            'bpmn:ManualTask',
            'bpmn-icon-manual-task',
            'Ручная задача'
        ),

        'create.subprocess': createAction(
            'bpmn:SubProcess',
            'bpmn-icon-subprocess-expanded',
            'Развернутый подпроцесс',
            { isExpanded: true }
        ),

        'activity-separator': {
            group: 'activity',
            separator: true
        },

        // ШЛЮЗЫ (group: 'gateway')
        'create.exclusive-gateway': {
            ...createAction(
                'bpmn:ExclusiveGateway',
                'bpmn-icon-gateway-xor',
                'Эксклюзивный шлюз XOR'
            ),
            group: 'gateway'
        },

        'create.parallel-gateway': {
            ...createAction(
                'bpmn:ParallelGateway',
                'bpmn-icon-gateway-parallel',
                'Параллельный шлюз AND'
            ),
            group: 'gateway'
        },

        'create.inclusive-gateway': {
            ...createAction(
                'bpmn:InclusiveGateway',
                'bpmn-icon-gateway-or',
                'Инклюзивный шлюз OR'
            ),
            group: 'gateway'
        },

        'create.event-gateway': {
            ...createAction(
                'bpmn:EventBasedGateway',
                'bpmn-icon-gateway-eventbased',
                'Событийный шлюз'
            ),
            group: 'gateway'
        },

        'gateway-separator': {
            group: 'gateway',
            separator: true
        },

        // ДАННЫЕ И ДОПОЛНИТЕЛЬНЫЕ ЭЛЕМЕНТЫ (group: 'data')
        'create.data-object': {
            ...createAction(
                'bpmn:DataObjectReference',
                'bpmn-icon-data-object',
                'Объект данных'
            ),
            group: 'data'
        },

        'create.data-store': {
            ...createAction(
                'bpmn:DataStoreReference',
                'bpmn-icon-data-store',
                'Хранилище данных'
            ),
            group: 'data'
        },

        'create.text-annotation': {
            ...createAction(
                'bpmn:TextAnnotation',
                'bpmn-icon-text-annotation',
                'Текстовая аннотация'
            ),
            group: 'data'
        },

        'create.group': {
            ...createAction(
                'bpmn:Group',
                'bpmn-icon-group',
                'Группа элементов'
            ),
            group: 'data'
        },

        // СОВМЕСТНАЯ РАБОТА (group: 'collaboration')
        'create.participant': {
            ...createAction(
                'bpmn:Participant',
                'bpmn-icon-participant',
                'Пул (участник процесса)',
                { isExpanded: true }
            ),
            group: 'collaboration'
        }
    };
};