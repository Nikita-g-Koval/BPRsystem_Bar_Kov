
export default function CustomPaletteProvider(
    palette,
    create,
    elementFactory,
    translate
) {
    this.create = create;
    this.elementFactory = elementFactory;
    this.translate = translate;

    palette.registerProvider(this);
}

CustomPaletteProvider.$inject = [
    'palette',
    'create',
    'elementFactory',
    'translate'
];

CustomPaletteProvider.prototype.getPaletteEntries = function () {
    const create = this.create;
    const elementFactory = this.elementFactory;
    const translate = this.translate;

    // Универсальная функция создания элемента
    function createAction(type, icon, title, options = {}) {
        function createElement(event) {
            const shape = elementFactory.createShape({
                type,
                ...options
            });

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

    return {
        // СОБЫТИЯ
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

        // ЗАДАЧИ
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

        // ШЛЮЗЫ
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

        // ДАННЫЕ И ДОПОЛНИТЕЛЬНЫЕ ЭЛЕМЕНТЫ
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

        // ПУЛ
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
