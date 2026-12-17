export default function CustomPaletteProvider(
    palette,
    create,
    elementFactory,
    translate,
    moddle
) {
    this.create = create;
    this.elementFactory = elementFactory;
    this.translate = translate;
    this.moddle = moddle;

    palette.registerProvider(this);
}

CustomPaletteProvider.$inject = [
    'palette',
    'create',
    'elementFactory',
    'translate',
    'moddle'
];

CustomPaletteProvider.prototype.getPaletteEntries = function () {
    const create = this.create;
    const elementFactory = this.elementFactory;
    const translate = this.translate;
    const moddle = this.moddle;

    // ======================
    // Фабрика действий палитры
    // ======================
    function createAction(type, icon, title, options = {}) {
        function createElement(event) {
            let shape;

            // --- Пул / дорожка ---
            if (type === 'bpmn:Participant') {
                shape = elementFactory.createParticipantShape({
                    type: 'bpmn:Participant',
                    isExpanded: options.isExpanded !== false
                });
                create.start(event, shape);
                return;
            }

            if (type === 'bpmn:Lane') {
                shape = elementFactory.createParticipantShape({
                    type: 'bpmn:Lane',
                    isExpanded: true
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

                // Multiple / ParallelMultiple — особый случай
                if (options.eventDefinitionType === 'bpmn:ParallelMultipleEventDefinition') {
                    businessObject.parallelMultiple = true;
                }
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

            // --- SubProcess (collapsed / triggeredByEvent / ad-hoc) ---
            if (type === 'bpmn:SubProcess') {
                const subProps = {};
                if (options.triggeredByEvent) subProps.triggeredByEvent = true;
                if (options.isAdHoc) subProps.isAdHoc = true;
                if (options.isExpanded === false) subProps.isExpanded = false;

                if (Object.keys(subProps).length) {
                    businessObject = moddle.create('bpmn:SubProcess', subProps);
                }
            }

            // --- Маркеры активности (loop / MI / compensation) ---
            if (options.marker) {
                if (!businessObject) {
                    businessObject = moddle.create(type, {});
                }

                switch (options.marker) {
                    case 'loop':
                        businessObject.loopCharacteristics =
                            moddle.create('bpmn:StandardLoopCharacteristics');
                        break;
                    case 'parallel-mi':
                        businessObject.loopCharacteristics =
                            moddle.create('bpmn:MultiInstanceLoopCharacteristics', {
                                isSequential: false
                            });
                        break;
                    case 'sequential-mi':
                        businessObject.loopCharacteristics =
                            moddle.create('bpmn:MultiInstanceLoopCharacteristics', {
                                isSequential: true
                            });
                        break;
                    case 'compensation':
                        businessObject.isForCompensation = true;
                        break;
                }
            }

            // --- EventBasedGateway с instantiate ---
            if (type === 'bpmn:EventBasedGateway' && options.instantiate) {
                businessObject = moddle.create('bpmn:EventBasedGateway', {
                    instantiate: true,
                    eventGatewayType: options.eventGatewayType || 'Exclusive'
                });
            }

            // --- Непрерывающие события ---
            if (type === 'bpmn:BoundaryEvent' && options.nonInterrupting) {
                if (!businessObject) businessObject = moddle.create('bpmn:BoundaryEvent', {});
                businessObject.cancelActivity = false;
            }

            if (type === 'bpmn:StartEvent' && options.nonInterrupting) {
                if (!businessObject) businessObject = moddle.create('bpmn:StartEvent', {});
                businessObject.isInterrupting = false;
            }

            // --- Финальная защита: parallelMultiple только для catching ---
            if (businessObject && businessObject.parallelMultiple === true &&
                (businessObject.$instanceOf('bpmn:IntermediateThrowEvent') ||
                    businessObject.$instanceOf('bpmn:EndEvent'))) {
                businessObject.parallelMultiple = false;
            }

            // --- Создание shape ---
            if (businessObject) {
                shape = elementFactory.createShape({
                    type: businessObject.$type,
                    businessObject: businessObject,
                    isExpanded: options.isExpanded
                });
            } else {
                shape = elementFactory.createShape({
                    type,
                    isExpanded: options.isExpanded
                });
            }

            create.start(event, shape);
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
        // ---------- СОБЫТИЯ ----------
        'create.start-event': {
            ...createAction(
                'bpmn:StartEvent',
                'bpmn-icon-start-event-none',
                'Начальное событие'
            ),
            group: 'event'
        },

        'create.start-event-message': {
            ...createAction(
                'bpmn:StartEvent',
                'bpmn-icon-start-event-message',
                'Начальное событие — сообщение',
                { eventDefinitionType: 'bpmn:MessageEventDefinition' }
            ),
            group: 'event'
        },

        'create.start-event-timer': {
            ...createAction(
                'bpmn:StartEvent',
                'bpmn-icon-start-event-timer',
                'Начальное событие — таймер',
                { eventDefinitionType: 'bpmn:TimerEventDefinition' }
            ),
            group: 'event'
        },

        'create.start-event-non-interrupting': {
            ...createAction(
                'bpmn:StartEvent',
                'bpmn-icon-start-event-non-interrupting',
                'Начальное событие (непрерывающее)',
                { nonInterrupting: true }
            ),
            group: 'event'
        },

        'create.intermediate-catch-message': {
            ...createAction(
                'bpmn:IntermediateCatchEvent',
                'bpmn-icon-intermediate-event-catch-message',
                'Промежуточное обрабатывающее — сообщение',
                { eventDefinitionType: 'bpmn:MessageEventDefinition' }
            ),
            group: 'event'
        },

        'create.intermediate-catch-timer': {
            ...createAction(
                'bpmn:IntermediateCatchEvent',
                'bpmn-icon-intermediate-event-catch-timer',
                'Промежуточное обрабатывающее — таймер',
                { eventDefinitionType: 'bpmn:TimerEventDefinition' }
            ),
            group: 'event'
        },

        'create.intermediate-catch-signal': {
            ...createAction(
                'bpmn:IntermediateCatchEvent',
                'bpmn-icon-intermediate-event-catch-signal',
                'Промежуточное обрабатывающее — сигнал',
                { eventDefinitionType: 'bpmn:SignalEventDefinition' }
            ),
            group: 'event'
        },

        'create.intermediate-throw-message': {
            ...createAction(
                'bpmn:IntermediateThrowEvent',
                'bpmn-icon-intermediate-event-throw-message',
                'Промежуточное генерирующее — сообщение',
                { eventDefinitionType: 'bpmn:MessageEventDefinition' }
            ),
            group: 'event'
        },

        'create.intermediate-throw-signal': {
            ...createAction(
                'bpmn:IntermediateThrowEvent',
                'bpmn-icon-intermediate-event-throw-signal',
                'Промежуточное генерирующее — сигнал',
                { eventDefinitionType: 'bpmn:SignalEventDefinition' }
            ),
            group: 'event'
        },

        'create.boundary-event': {
            ...createAction(
                'bpmn:BoundaryEvent',
                'bpmn-icon-intermediate-event-catch-none',
                'Граничное событие'
            ),
            group: 'event'
        },

        'create.boundary-event-non-interrupting': {
            ...createAction(
                'bpmn:BoundaryEvent',
                'bpmn-icon-intermediate-event-catch-non-interrupting',
                'Граничное событие (непрерывающее)',
                { nonInterrupting: true }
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

        'create.end-event-terminate': {
            ...createAction(
                'bpmn:EndEvent',
                'bpmn-icon-end-event-terminate',
                'Конечное событие — останов',
                { eventDefinitionType: 'bpmn:TerminateEventDefinition' }
            ),
            group: 'event'
        },

        'create.end-event-message': {
            ...createAction(
                'bpmn:EndEvent',
                'bpmn-icon-end-event-message',
                'Конечное событие — сообщение',
                { eventDefinitionType: 'bpmn:MessageEventDefinition' }
            ),
            group: 'event'
        },

        'event-separator': {
            group: 'event',
            separator: true
        },

        // ---------- ЗАДАЧИ ----------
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

        'create.send-task': createAction(
            'bpmn:SendTask',
            'bpmn-icon-send-task',
            'Задача отправки'
        ),

        'create.receive-task': createAction(
            'bpmn:ReceiveTask',
            'bpmn-icon-receive-task',
            'Задача получения'
        ),

        'create.business-rule-task': createAction(
            'bpmn:BusinessRuleTask',
            'bpmn-icon-business-rule-task',
            'Бизнес-правило'
        ),

        'create.subprocess': createAction(
            'bpmn:SubProcess',
            'bpmn-icon-subprocess-expanded',
            'Развернутый подпроцесс',
            { isExpanded: true }
        ),

        'create.subprocess-collapsed': createAction(
            'bpmn:SubProcess',
            'bpmn-icon-subprocess-collapsed',
            'Свернутый подпроцесс',
            { isExpanded: false }
        ),

        'create.call-activity': createAction(
            'bpmn:CallActivity',
            'bpmn-icon-call-activity',
            'Вызов внешнего процесса'
        ),

        'create.loop-task': createAction(
            'bpmn:Task',
            'bpmn-icon-loop-marker',
            'Циклическая задача',
            { marker: 'loop' }
        ),

        'create.parallel-mi-task': createAction(
            'bpmn:Task',
            'bpmn-icon-parallel-mi-marker',
            'Параллельные экземпляры',
            { marker: 'parallel-mi' }
        ),

        'create.sequential-mi-task': createAction(
            'bpmn:Task',
            'bpmn-icon-sequential-mi-marker',
            'Последовательные экземпляры',
            { marker: 'sequential-mi' }
        ),

        'create.compensation-task': createAction(
            'bpmn:Task',
            'bpmn-icon-compensation-marker',
            'Компенсационная задача',
            { marker: 'compensation' }
        ),

        'create.ad-hoc-subprocess': createAction(
            'bpmn:SubProcess',
            'bpmn-icon-subprocess-expanded',
            'Ad-hoc подпроцесс',
            { isExpanded: true, isAdHoc: true }
        ),

        'create.event-subprocess': createAction(
            'bpmn:SubProcess',
            'bpmn-icon-subprocess-expanded',
            'Событийный подпроцесс',
            { isExpanded: false, triggeredByEvent: true }
        ),

        'activity-separator': {
            group: 'activity',
            separator: true
        },

        // ---------- ШЛЮЗЫ ----------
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

        'create.complex-gateway': {
            ...createAction(
                'bpmn:ComplexGateway',
                'bpmn-icon-gateway-complex',
                'Сложный шлюз'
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

        'create.event-gateway-instantiate': {
            ...createAction(
                'bpmn:EventBasedGateway',
                'bpmn-icon-gateway-eventbased',
                'Событийный шлюз (instantiate)',
                { instantiate: true, eventGatewayType: 'Exclusive' }
            ),
            group: 'gateway'
        },

        'gateway-separator': {
            group: 'gateway',
            separator: true
        },

        // ---------- ДАННЫЕ И ДОПОЛНИТЕЛЬНЫЕ ЭЛЕМЕНТЫ ----------
        'create.data-object': {
            ...createAction(
                'bpmn:DataObjectReference',
                'bpmn-icon-data-object',
                'Объект данных'
            ),
            group: 'data'
        },

        'create.data-object-collection': {
            ...createAction(
                'bpmn:DataObjectReference',
                'bpmn-icon-data-object',
                'Коллекция данных',
                { isCollection: true }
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

        // ---------- ПУЛ ----------
        'create.participant': {
            ...createAction(
                'bpmn:Participant',
                'bpmn-icon-participant',
                'Пул (участник процесса)',
                { isExpanded: true }
            ),
            group: 'collaboration'
        },

        'create.participant-collapsed': {
            ...createAction(
                'bpmn:Participant',
                'bpmn-icon-participant',
                'Пул (свернутый)',
                { isExpanded: false }
            ),
            group: 'collaboration'
        },

        'create.lane': {
            ...createAction(
                'bpmn:Lane',
                'bpmn-icon-lane',
                'Дорожка'
            ),
            group: 'collaboration'
        }
    };
};