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

            var process = new ProcessModel
            {
                Name = request.Name ?? "Новый процесс",
                BpmnXml = request.Xml,
                CreatedAt = DateTime.UtcNow
            };

            _context.ProcessModels.Add(process);
            await _context.SaveChangesAsync();

            return Ok(new { Message = "Схема успешно сохранена!", Id = process.Id });
        }

        // Получение списка всех схем (без XML)
        [HttpGet("list")]
        public async Task<IActionResult> GetDiagramList()
        {
            var list = await _context.ProcessModels
                .Select(p => new { p.Id, p.Name, p.CreatedAt })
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
    }
}
