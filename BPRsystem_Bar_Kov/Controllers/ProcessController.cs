using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Xml.Linq;
using BPRsystem_Bar_Kov.Helpers;
using BPRsystem_Bar_Kov.Helpers.BPRsystem_Bar_Kov.Helpers;

namespace BPRsystem_Bar_Kov.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ProcessController : ControllerBase
    {
        // Связь с бд
        private readonly AppDbContext _context;

        public ProcessController(AppDbContext context)
        {
            _context = context;
        }

        // Метод сохранения диаграммы
        [HttpPost("save")]
        public async Task<IActionResult> SaveDiagram([FromBody] SaveDiagramRequest request)
        {
            if (request == null || string.IsNullOrEmpty(request.Xml))
                return BadRequest("XML не может быть пустым");

            int newVersion = 1;

            // Если это новая версия существующей схемы (родитель был передан)
            if (request.ParentId is long parentId)
            {
                var parent = await _context.ProcessModels.FindAsync(parentId);
                if (parent != null) { newVersion = parent.Version + 1; }
                else { return NotFound("Родительская схема не найдена. Невозможно создать версию."); }
            }

            var process = new ProcessModel
            {
                Name = request.Name ?? "Новый процесс",
                BpmnXml = request.Xml,
                CreatedAt = DateTime.UtcNow,
                Version = newVersion,
                ParentId = request.ParentId,// Ссылка на родителя
            };

            _context.ProcessModels.Add(process); // <-- Метрики только после
            await _context.SaveChangesAsync(); // <-- сохранения процесса

            // Снимок метрик - ВАЖЕН ПОРЯДОК: МЕТРИКИ ТОЛЬКО ПОСЛЕ СОХРАНЕНИЯ process в БД
            var metric = new DiagramMetric
            {
                ProcessModelId = process.Id,
                TotalDuration = request.TotalDuration,
                TotalCost = request.TotalCost,
                TaskCount = request.TaskCount,
                BottleneckName = request.BottleneckName,
                BottleneckDuration = request.BottleneckDuration
            };
            _context.DiagramMetrics.Add(metric);
            await _context.SaveChangesAsync();

            return Ok(new { Message = "Схема успешно сохранена!", Id = process.Id, Version = process.Version });
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateDiagram(long id, [FromBody] SaveDiagramRequest request)
        {
            if (request == null || string.IsNullOrEmpty(request.Xml))
                return BadRequest("XML не может быть пустым");

            // Поиск схемы по ID
            var process = await _context.ProcessModels.FindAsync(id);
            if (process == null) return NotFound("Схема не найдена");

            // Обновление данных (версию и ParentId НЕ трогаем, т.к. это НЕ новая версия)
            process.Name = request.Name ?? process.Name;
            process.BpmnXml = request.Xml;

            // Сохранение изменений в базе
            _context.ProcessModels.Update(process);
            await _context.SaveChangesAsync();

            // Снимок метрик
            var metric = new DiagramMetric
            {
                ProcessModelId = process.Id,
                TotalDuration = request.TotalDuration,
                TotalCost = request.TotalCost,
                TaskCount = request.TaskCount,
                BottleneckName = request.BottleneckName,
                BottleneckDuration = request.BottleneckDuration
            };
            _context.DiagramMetrics.Add(metric);
            await _context.SaveChangesAsync();

            return Ok(new { Message = "Схема успешно обновлена!", Id = process.Id });
        }

        // ИЗМЕНИЛА для получения списка схем ТОЛЬКО ПОСЛЕДНЯЯ ВЕРСИЯ
        [HttpGet("list")]
        public async Task<IActionResult> GetDiagramList()
        {
            // Минимум данных для построения дерева
            var all = await _context.ProcessModels
                .Select(p => new { p.Id, p.ParentId, p.Version, p.CreatedAt })
                .ToListAsync();

            var parentLookup = all.ToDictionary(x => x.Id, x => x.ParentId);

            // Группировка по корню
            var latestIds = all
                .GroupBy(x => DiagramTreeHelper.FindRoot(x.Id, parentLookup))
                .Select(g => g
                    .OrderByDescending(x => x.Version)
                    .ThenByDescending(x => x.CreatedAt)
                    .First()
                    .Id)
                .ToList();

            if (latestIds.Count == 0)
                return Ok(Array.Empty<object>());

            var list = await _context.ProcessModels
                .Where(p => latestIds.Contains(p.Id))
                .OrderByDescending(p => p.CreatedAt)
                .Select(p => new
                {
                    p.Id,
                    p.Name,
                    p.CreatedAt,
                    p.Version,
                    p.ParentId,
                })
                .ToListAsync();

            return Ok(list);
        }

        // Возвращает список всех схем с группировкой по корню (корневой ID, массив версий)
        [HttpGet("list-all")]
        public async Task<IActionResult> GetAllVersions()
        {
            var all = await _context.ProcessModels
                .Select(p => new { p.Id, p.ParentId, p.Name, p.Version, p.CreatedAt })
                .ToListAsync();

            var parentLookup = all.ToDictionary(x => x.Id, x => x.ParentId);

            var groups = all
                .GroupBy(x => DiagramTreeHelper.FindRoot(x.Id, parentLookup))
                .Select(g => new
                {
                    RootId = g.Key,
                    Name = g.OrderBy(x => x.Version).First().Name,
                    Versions = g
                        .OrderByDescending(x => x.Version)
                        .ThenByDescending(x => x.CreatedAt)
                        .Select(x => new
                        {
                            x.Id,
                            x.Name,
                            x.Version,
                            x.CreatedAt,
                            x.ParentId
                        })
                        .ToList()
                })
                .OrderBy(g => g.Name)
                .ToList();

            return Ok(groups);
        }


        // Получение конкретной схемы по ID (с XML)
        [HttpGet("{id}")]
        public async Task<IActionResult> GetDiagramById(long id)
        {
            var process = await _context.ProcessModels.FindAsync(id);
            if (process == null) return NotFound("Схема не найдена");
            return Ok(process);
        }

        // Удаление конкретной схемы по ID
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteDiagramById(long id)
        {
            var process = await _context.ProcessModels.FindAsync(id);
            if (process == null) return NotFound("Схема не найдена");
            _context.ProcessModels.Remove(process);
            await _context.SaveChangesAsync();
            return Ok("Схема успешно удалена");
        }

        // ПОЛУЧЕНИЕ ВЕРСИЙ (Использую для выпадающего списка версий в верхнем меню)
        [HttpGet("{id}/versions")]
        public async Task<IActionResult> GetVersions(long id)
        {
            var current = await _context.ProcessModels.FindAsync(id);
            if (current == null) return NotFound("Схема не найдена");

            // Получения корня ветки (по ParentId до null)
            var rootId = current.Id;
            var parentId = current.ParentId;
            while (parentId != null)
            {
                var parent = await _context.ProcessModels.FindAsync(parentId);
                if (parent == null) break;
                rootId = parent.Id;
                parentId = parent.ParentId;
            }

            // Все id ветки (корень + все потомки корня)
            var all = await _context.ProcessModels
                .Select(p => new { p.Id, p.ParentId })
                .ToListAsync();

            var parentLookup = all.ToDictionary(x => x.Id, x => x.ParentId);

            bool BelongsToRoot(long candidateId)
            {
                var cur = candidateId;
                var guard = 0;
                while (guard++ < 10_000)
                {
                    if (cur == rootId) return true;
                    if (!parentLookup.TryGetValue(cur, out var p) || p == null) return false;
                    cur = p.Value;
                }
                return false;
            }

            var branchIds = all.Where(x => BelongsToRoot(x.Id)).Select(x => x.Id).ToList();

            // Возврещение всех версий конкретной ветки
            var versions = await _context.ProcessModels
                .Where(p => branchIds.Contains(p.Id))
                .OrderBy(p => p.Version)
                .Select(p => new
                {
                    p.Id,
                    p.Version,
                    p.CreatedAt,
                })
                .ToListAsync();

            return Ok(versions);
        }

        // Получение списка метрик по ID процесса
        [HttpGet("{id}/metrics")]
        public async Task<IActionResult> GetMetricsHistory(long id)
        {
            var history = await _context.DiagramMetrics
                .Where(m => m.ProcessModelId == id)
                .OrderBy(m => m.RecordedAt)
                .Select(m => new
                {
                    m.Id,
                    m.TotalDuration,
                    m.TotalCost,
                    m.TaskCount,
                    m.BottleneckName,
                    m.BottleneckDuration,
                    m.RecordedAt
                })
                .ToListAsync();

            return Ok(history);
        }

        // Метод сравнения метрик двух схем, принимает id схемы "как есть" и id схемы "как будет"
        [HttpGet("compare")]
        public async Task<IActionResult> CompareDiagrams(long fromId, long toId)
        {
            var from = await _context.ProcessModels.FindAsync(fromId);
            var to = await _context.ProcessModels.FindAsync(toId);

            if (from == null || to == null)
                return NotFound("Одна из схем не найдена");

            // Получение последних снимков метрик
            var fromMetric = await _context.DiagramMetrics
                .Where(m => m.ProcessModelId == fromId)
                .OrderByDescending(m => m.RecordedAt)
                .FirstOrDefaultAsync();

            var toMetric = await _context.DiagramMetrics
                .Where(m => m.ProcessModelId == toId)
                .OrderByDescending(m => m.RecordedAt)
                .FirstOrDefaultAsync();

            // Если снимков нет — возвращаются нули
            double fromDuration = fromMetric?.TotalDuration ?? 0;
            double toDuration = toMetric?.TotalDuration ?? 0;
            double fromCost = fromMetric?.TotalCost ?? 0;
            double toCost = toMetric?.TotalCost ?? 0;
            int fromTasks = fromMetric?.TaskCount ?? 0;
            int toTasks = toMetric?.TaskCount ?? 0;

            // Возвращает данные последней метрики для from и to + их дельта
            return Ok(new
            {
                from = new { from.Id, from.Name, from.Version, Duration = fromDuration, Cost = fromCost, Tasks = fromTasks },
                to = new { to.Id, to.Name, to.Version, Duration = toDuration, Cost = toCost, Tasks = toTasks },
                delta = new
                {
                    DurationPercent = fromDuration > 0 ? Math.Round((toDuration - fromDuration) / fromDuration * 100, 1) : 0,
                    CostPercent = fromCost > 0 ? Math.Round((toCost - fromCost) / fromCost * 100, 1) : 0,
                    TasksPercent = fromTasks > 0 ? Math.Round((double)(toTasks - fromTasks) / fromTasks * 100, 1) : 0
                }
            });
        }

        // Метод расчёта узкого места (bottleneck)
        private (string name, double duration) FindBottleneck(string bpmnXml)
        {
            if (string.IsNullOrEmpty(bpmnXml)) return ("—", 0);

            try
            {
                var doc = System.Xml.Linq.XDocument.Parse(bpmnXml);
                XNamespace bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
                XNamespace bpr = "http://bprsystem.local/schema/bpr";

                double maxDuration = 0;
                string bottleneckName = "—";

                foreach (var task in doc.Descendants(bpmn + "task")
                             .Concat(doc.Descendants(bpmn + "userTask"))
                             .Concat(doc.Descendants(bpmn + "serviceTask"))
                             .Concat(doc.Descendants(bpmn + "scriptTask"))
                             .Concat(doc.Descendants(bpmn + "manualTask"))
                             .Concat(doc.Descendants(bpmn + "subProcess")))
                {
                    var durationAttr = task.Attribute(bpr + "duration");
                    if (durationAttr != null && double.TryParse(durationAttr.Value, out double d))
                    {
                        if (d > maxDuration)
                        {
                            maxDuration = d;
                            bottleneckName = task.Attribute("name")?.Value ?? task.Attribute("id")?.Value ?? "Без названия";
                        }
                    }
                }

                return (bottleneckName, maxDuration);
            }
            catch
            {
                return ("—", 0);
            }
        }

        // Data Transfer Object class для данных с фронтенда
        public class SaveDiagramRequest
        {
            public string Xml { get; set; }
            public string? Name { get; set; }

            // Если null - создается новая схема. Если есть ID - создается новая версия этой схемы.
            public long? ParentId { get; set; }

            // Метрики
            public double TotalDuration { get; set; }
            public double TotalCost { get; set; }
            public int TaskCount { get; set; }
            public string? BottleneckName { get; set; }
            public double BottleneckDuration { get; set; }
        }


    }
}
