// Подключение элементов
const select = document.getElementById('diagram-select-metrics');
const chartBlock = document.getElementById('chart-block');
const noDataMsg = document.getElementById('no-data-msg');
const canvas = document.getElementById('metrics-chart');

// Ссылк на текущий экземпляр графика
let chartInstance = null;

// Загрузка списка схем
async function loadDiagramList() {
    const res = await fetch('/api/process/list');
    const list = await res.json();

    select.innerHTML = '<option value="">-- Выберите схему --</option>';
    list.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = `${item.name} V${item.version}`;
        select.appendChild(opt);
    });
}

// Загрузка истории метрик и отрисовка графика
async function loadMetrics(id) {
    // Получение метрик
    const res = await fetch(`/api/process/${id}/metrics`);
    if (!res.ok) {
        chartBlock.style.display = 'none'; // скрываем графи
        noDataMsg.style.display = 'block'; // вывод сообщения("нет данных")
        return;
    }

    // Проверка, что данные метрик есть
    const history = await res.json();
    if (!history || history.length === 0) {
        chartBlock.style.display = 'none';
        noDataMsg.style.display = 'block';
        return;
    }

    chartBlock.style.display = 'block'; // отображем график
    noDataMsg.style.display = 'none'; // сообщение убираем

    // массив подписей на графике
    const labels = history.map(h => new Date(h.recordedAt).toLocaleString());
    // массив значений длительности
    const durations = history.map(h => h.totalDuration);
    // массив значений стоимости
    const costs = history.map(h => h.totalCost);

    if (chartInstance) chartInstance.destroy();

    chartInstance = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels: labels,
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
        // всплывающие пояснения на графике
        options: {
            responsive: true,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top' },
                title: { display: true, text: 'История метрик по сохранениям' }
            },
            scales: {
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    title: { display: true, text: 'Длительность (мин.)' }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    title: { display: true, text: 'Стоимость (руб.)' },
                    grid: { drawOnChartArea: false }
                }
            }
        }
    });
}

// Обработчик выбора схемы
select.addEventListener('change', () => {
    const id = select.value;
    if (!id) {
        chartBlock.style.display = 'none';
        noDataMsg.style.display = 'none';
        return;
    }
    loadMetrics(id);
});

loadDiagramList();