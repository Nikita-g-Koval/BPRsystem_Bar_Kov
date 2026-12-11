using Microsoft.AspNetCore.Mvc;
using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Models;
using Microsoft.EntityFrameworkCore;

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

        // Метод сохранения диаграммы, передаётся только имя и xml
        [HttpPost("save")]
        public async Task<IActionResult> SaveDiagram([FromBody] SaveDiagramRequest request)
        {
            if (request == null || string.IsNullOrEmpty(request.Xml))
                return BadRequest("XML не может быть пустым");

            int newVersion = 1;

            // Если это новая версия существующей схемы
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
                ParentId = request.ParentId // Ссылка на родителя
            };

            _context.ProcessModels.Add(process);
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

            // Сохраняем изменения в базе
            _context.ProcessModels.Update(process);
            await _context.SaveChangesAsync();

            return Ok(new { Message = "Схема успешно обновлена!", Id = process.Id });
        }

        // Получение списка всех схем (без XML)
        [HttpGet("list")]
        public async Task<IActionResult> GetDiagramList()
        {
            var list = await _context.ProcessModels
                .Select(p => new { p.Id, p.Name, p.CreatedAt, p.Version, p.ParentId })
                .OrderByDescending(p => p.CreatedAt) // Сначала новые
                .ToListAsync();
            return Ok(list);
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
    }

    // Data Transfer Object class для данных с фронтенда
    public class SaveDiagramRequest
    {
        public string Xml { get; set; }
        public string? Name { get; set; }

        // Если null - создается новая схема. Если есть ID - создается новая версия этой схемы.
        public long? ParentId { get; set; }
    }
}
