using Microsoft.AspNetCore.Mvc;
using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Models;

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
    }

    // Data Transfer Object class для данных с фронтенда
    public class SaveDiagramRequest
    {
        public string Xml { get; set; }
        public string? Name { get; set; }
    }
}
