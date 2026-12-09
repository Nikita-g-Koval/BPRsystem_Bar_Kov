// ======================
// ПРАВИЛА BPMN ДЛЯ ШЛЮЗОВ
// (OMG BPMN 2.0, раздел 10.5)
// ======================

export const GATEWAY_RULES = {
    'bpmn:ExclusiveGateway': {
        minIncoming: 1, minOutgoing: 1, maxOutgoing: Infinity, maxIncoming: Infinity,
        description: 'XOR: ровно один исходящий поток при split; при merge — все входящие сливаются.'
    },
    'bpmn:ParallelGateway': {
        minIncoming: 1, minOutgoing: 1, maxOutgoing: Infinity, maxIncoming: Infinity,
        description: 'AND: все входящие должны сработать; все исходящие активируются.'
    },
    'bpmn:InclusiveGateway': {
        minIncoming: 1, minOutgoing: 1, maxOutgoing: Infinity, maxIncoming: Infinity,
        description: 'OR: один или несколько исходящих; при merge ждёт все активные входящие.'
    },
    'bpmn:ComplexGateway': {
        minIncoming: 1, minOutgoing: 1, maxOutgoing: Infinity, maxIncoming: Infinity,
        description: 'Complex: условия задаются атрибутом activationCondition.'
    },
    'bpmn:EventBasedGateway': {
        minIncoming: 1, minOutgoing: 2, maxOutgoing: Infinity, maxIncoming: 1,
        description: 'Event-Based: ровно одно входящее, минимум два исходящих (к catch-событиям или receive task).'
    }
};

// Проверка конкретного шлюза
export function validateGateway(element, elementRegistry) {
    const bo = element.businessObject;
    const errors = [];

    let ruleKey = null;
    for (const key of Object.keys(GATEWAY_RULES)) {
        if (bo.$instanceOf(key)) {
            ruleKey = key;
            break;
        }
    }

    if (!ruleKey) return { valid: true, errors: [] };

    const rule = GATEWAY_RULES[ruleKey];

    // Берем длины из element, так как bo.incoming/outgoing могут отставать
    const incoming = (element.incoming || []).length;
    const outgoing = (element.outgoing || []).length;

    // СПЕЦИАЛЬНАЯ ПРОВЕРКА ДЛЯ СТАРТОВЫХ EVENT-BASED GATEWAY
    if (ruleKey === 'bpmn:EventBasedGateway' && bo.instantiate === true) {
        if (incoming > 0) {
            errors.push('Стартовый Event-Based Gateway не должен иметь входящих потоков.');
        }
        if (outgoing < 2) {
            errors.push('Стартовый Event-Based Gateway должен иметь минимум 2 исходящих потока.');
        }
    } else {
        // Обычные проверки
        if (incoming < rule.minIncoming) errors.push(`Входящих потоков: ${incoming}, нужно минимум ${rule.minIncoming}.`);
        if (outgoing < rule.minOutgoing) errors.push(`Исходящих потоков: ${outgoing}, нужно минимум ${rule.minOutgoing}.`);
        if (incoming > rule.maxIncoming) errors.push(`Входящих потоков: ${incoming}, максимум ${rule.maxIncoming}.`);
        if (outgoing > rule.maxOutgoing) errors.push(`Исходящих потоков: ${outgoing}, максимум ${rule.maxOutgoing}.`);
    }

    // Event-Based: исходящие должны вести к catch-событиям или ReceiveTask
    if (ruleKey === 'bpmn:EventBasedGateway') {
        (bo.outgoing || []).forEach((flow, i) => {
            const target = flow.targetRef;
            if (target) {
                const valid = target.$instanceOf('bpmn:IntermediateCatchEvent') ||
                    target.$instanceOf('bpmn:ReceiveTask');
                if (!valid) {
                    errors.push(`Исходящий поток #${i + 1} должен вести к Intermediate Catch Event или Receive Task.`);
                }
            }
        });
    }

    // Параллельный split: исходящие должны иметь тип None
    if (ruleKey === 'bpmn:ParallelGateway' && outgoing > 1) {
        (bo.outgoing || []).forEach((flow, i) => {
            if (flow.conditionExpression) {
                errors.push(`Исходящий поток #${i + 1} у параллельного шлюза не может иметь условие.`);
            }
        });
    }

    return { valid: errors.length === 0, errors, rule };
}

// Проверка всех шлюзов на диаграмме
export function validateAllGateways(elementRegistry) {
    const results = [];
    elementRegistry.forEach(element => {
        if (element.businessObject && element.businessObject.$instanceOf('bpmn:Gateway')) {
            const result = validateGateway(element, elementRegistry);
            if (!result.valid) {
                results.push({ element, errors: result.errors });
            }
        }
    });
    return results;
}