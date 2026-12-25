// Получение элементов
const fromSelect = document.getElementById('from-select');
const toSelect = document.getElementById('to-select');
const compareBtn = document.getElementById('compare-btn');
const resultBlock = document.getElementById('compare-result');
const tbody = document.getElementById('compare-tbody');


// Функция загрузки списка схем в выпадающие списки: "как есть" и "как будет"
async function loadList() {
    // получение списка схем
    const res = await fetch('/api/process/list');
    const list = await res.json();

    // Заполнение списков
    [fromSelect, toSelect].forEach(select => {
        // Заглушки в оба списка
        select.innerHTML = select === fromSelect
            ? '<option value="">-- As-Is (было) --</option>'
            : '<option value="">-- To-Be (стало) --</option>';

        // Загрузка списка схем в каждый выпадающий список
        list.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item.id;
            opt.textContent = `${item.name} V${item.version}`;
            select.appendChild(opt);
        });
    });
}

// Раскраска и форматирование данных дельты, отрицательная - ▼ красный, положительная - ▲ зелёный, 0 - серый
function formatDelta(percent) {
    if (percent === 0) return '<span class="text-muted">0%</span>';
    const isNegative = percent < 0;
    const color = isNegative ? 'green' : 'red';
    const arrow = isNegative ? '▼' : '▲';
    return `<span style="color:${color}; font-weight:bold;">${arrow} ${Math.abs(percent)}%</span>`;
}

// Обработчик кнопки "Сравнить"
compareBtn.addEventListener('click', async () => {
    const fromId = fromSelect.value;
    const toId = toSelect.value;

    // Проверка выбранных схем
    if (!fromId || !toId) {
        alert('Выберите обе версии для сравнения');
        return;
    }

    // GET-запрос с id схем на сравнение
    const res = await fetch(`/api/process/compare?fromId=${fromId}&toId=${toId}`);
    if (!res.ok) {
        alert('Ошибка при сравнении');
        return;
    }

    // Отображение полученных данных
    const data = await res.json();
    resultBlock.style.display = 'block';

    tbody.innerHTML = `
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

// Загрузка списка схем при инициализации страницы
loadList();