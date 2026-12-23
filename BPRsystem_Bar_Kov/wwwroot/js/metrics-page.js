// ===== DOM =====
const selectMetrics = document.getElementById('diagram-select-metrics');
const chartBlock = document.getElementById('chart-block');
const noDataMsg = document.getElementById('no-data-msg');
const canvas = document.getElementById('metrics-chart');
const kpiCards = document.getElementById('kpi-cards');

const fromSelect = document.getElementById('from-select');
const toSelect = document.getElementById('to-select');
const compareBtn = document.getElementById('compare-btn');
const compareResult = document.getElementById('compare-result');
const compareTbody = document.getElementById('compare-tbody');
const familySelect = document.getElementById('family-select');

const bottleneckBlock = document.getElementById('bottleneck-block');
const bottleneckName = document.getElementById('bottleneck-name');
const bottleneckDuration = document.getElementById('bottleneck-duration');

let familiesCache = []; // сюда сохраняются сгруппированные данные
// Переменная графика
let chartInstance = null;

// ===== Утилита форматирования дельты (возвращает раскрашенное значение дельты со стрелкой ▼/▲) =====
function formatDelta(percent) {
    if (percent === 0) return '<span class="text-muted">0%</span>';
    const isNegative = percent < 0;
    const color = isNegative ? 'green' : 'red';
    const arrow = isNegative ? '▼' : '▲';
    return `<span style="color:${color}; font-weight:bold;">${arrow} ${Math.abs(percent)}%</span>`;
}

// ===== Загрузка семей и списков =====
async function loadFamiliesAndLists() {
    const res = await fetch('/api/process/list-all');
    familiesCache = await res.json();

    // Основной селект метрик — тоже заполним всеми версиями (плоский список)
    selectMetrics.innerHTML = '<option value="">-- Выберите схему --</option>';

    familiesCache.forEach(family => {
        family.versions.forEach(v => {
            const opt = document.createElement('option');
            opt.value = v.id;
            opt.textContent = `${family.name} V${v.version}`;
            selectMetrics.appendChild(opt);
        });
    });

    // Селект семьи для сравнения
    familySelect.innerHTML = '<option value="">-- Выберите процесс --</option>';
    familiesCache.forEach(family => {
        const opt = document.createElement('option');
        opt.value = family.rootId;
        opt.textContent = family.name;
        familySelect.appendChild(opt);
    });
}

// ===== Заполнение селектов версий при выборе семьи =====
function fillVersionSelects(family) {
    fromSelect.innerHTML = '<option value="">-- As-Is (было) --</option>';
    toSelect.innerHTML = '<option value="">-- To-Be (стало) --</option>';

    if (!family) return;

    family.versions.forEach(v => {
        const label = `V${v.version} — ${v.name}`;

        const opt1 = document.createElement('option');
        opt1.value = v.id;
        opt1.textContent = label;
        fromSelect.appendChild(opt1);

        const opt2 = opt1.cloneNode(true);
        toSelect.appendChild(opt2);
    });

    // Автовыбор: As-Is = самая старая (последняя в списке, т.к. отсортировано по убыванию), To-Be = самая новая
    if (family.versions.length >= 2) {
        fromSelect.value = family.versions[family.versions.length - 1].id;
        toSelect.value = family.versions[0].id;
    }
}

// ===== Загрузка метрик и отрисовка графика + KPI =====
async function loadMetrics(id) {
    const res = await fetch(`/api/process/${id}/metrics`);
    // Если ответ не Ok
    if (!res.ok) {
        chartBlock.style.display = 'none'; // Скрыть график
        noDataMsg.style.display = 'block'; // Показать сообщение("нет изображения")
        kpiCards.style.display = 'none'; // Скрыть карточки
        bottleneckBlock.style.display = 'none'; // Скрыть bottleneck
        return;
    }

    const history = await res.json();
    // Если данных нет
    if (!history || history.length === 0) {
        chartBlock.style.display = 'none';
        noDataMsg.style.display = 'block';
        kpiCards.style.display = 'none';
        bottleneckBlock.style.display = 'none';
        return;
    }

    chartBlock.style.display = 'block'; // Отобразить график
    noDataMsg.style.display = 'none'; // Скрыть изображение
    kpiCards.style.display = 'grid'; // Отобразить карточки

    // Последний снимок — для KPI(карточки) и узкого места(bottleneck)
    const last = history[history.length - 1];
    document.getElementById('kpi-duration').textContent = last.totalDuration;
    document.getElementById('kpi-cost').textContent = last.totalCost;
    document.getElementById('kpi-tasks').textContent = last.taskCount;

    // Дельта между предпоследним и последним
    if (history.length >= 2) {
        const prev = history[history.length - 2];
        const delta = prev.totalDuration > 0
            ? Math.round((last.totalDuration - prev.totalDuration) / prev.totalDuration * 100 * 10) / 10
            : 0;
        document.getElementById('kpi-delta').innerHTML = formatDelta(delta);
    } else {
        document.getElementById('kpi-delta').textContent = '—';
    }

    // Узкое место (пока — просто самая долгая задача из последнего снимка, если бэкенд вернёт)
    if (last.bottleneckName && last.bottleneckDuration > 0) {
        bottleneckBlock.style.display = 'block';
        bottleneckName.textContent = last.bottleneckName;
        bottleneckDuration.textContent = last.bottleneckDuration || '—';
    } else {
        bottleneckBlock.style.display = 'none';
    }

    // ===== График =====
    // массив подписей на графике
    const labels = history.map(h => new Date(h.recordedAt).toLocaleString());
    // массив значений длительности
    const durations = history.map(h => h.totalDuration);
    // массив значений стоимости
    const costs = history.map(h => h.totalCost);

    // Удаление предыдущего графика
    if (chartInstance) chartInstance.destroy();

    chartInstance = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Длительность (мин.)',
                    data: durations,
                    borderColor: '#2874A6',
                    backgroundColor: 'rgba(40, 116, 166, 0.1)',
                    fill: true,
                    tension: 0.3
                },
                {
                    label: 'Стоимость (руб.)',
                    data: costs,
                    borderColor: '#239B56',
                    backgroundColor: 'rgba(35, 155, 86, 0.1)',
                    fill: true,
                    tension: 0.3,
                    yAxisID: 'y1'
                }
            ]
        },
        // Пояснения при наведении
        options: {
            responsive: true,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top' },
                title: { display: true, text: 'История метрик по сохранениям' }
            },
            scales: {
                y: { type: 'linear', position: 'left', title: { display: true, text: 'Длительность (мин.)' } },
                y1: { type: 'linear', position: 'right', title: { display: true, text: 'Стоимость (руб.)' }, grid: { drawOnChartArea: false } }
            }
        }
    });
}

// ===== Сравнение As-Is vs To-Be =====
compareBtn.addEventListener('click', async () => {
    const fromId = fromSelect.value;
    const toId = toSelect.value;

    if (!fromId || !toId) {
        alert('Выберите обе версии для сравнения');
        return;
    }

    const res = await fetch(`/api/process/compare?fromId=${fromId}&toId=${toId}`);
    if (!res.ok) {
        alert('Ошибка при сравнении');
        return;
    }

    const data = await res.json();
    compareResult.style.display = 'block';

    compareTbody.innerHTML = `
        <tr>
            <td>Длительность (мин.)</td>
            <td>${data.from.duration}</td>
            <td>${data.to.duration}</td>
            <td>${formatDelta(data.delta.durationPercent)}</td>
        </tr>
        <tr>
            <td>Стоимость (руб.)</td>
            <td>${data.from.cost}</td>
            <td>${data.to.cost}</td>
            <td>${formatDelta(data.delta.costPercent)}</td>
        </tr>
        <tr>
            <td>Количество задач</td>
            <td>${data.from.tasks}</td>
            <td>${data.to.tasks}</td>
            <td>${formatDelta(data.delta.tasksPercent)}</td>
        </tr>
    `;
});

// ===== Обработчик выбора семьи =====
familySelect.addEventListener('change', () => {
    const rootId = familySelect.value;
    const family = familiesCache.find(f => String(f.rootId) === String(rootId));
    fillVersionSelects(family);
    compareResult.style.display = 'none';
});

// ===== Обработчик выбора схемы для графика =====
selectMetrics.addEventListener('change', () => {
    const id = selectMetrics.value;
    if (!id) {
        chartBlock.style.display = 'none';
        noDataMsg.style.display = 'none';
        kpiCards.style.display = 'none';
        bottleneckBlock.style.display = 'none';
        return;
    }
    loadMetrics(id);
});

// ===== Загрузка списка семей при старте =====
loadFamiliesAndLists();