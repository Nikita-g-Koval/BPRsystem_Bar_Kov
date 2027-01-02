using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BPRsystem_Bar_Kov.Controllers
{
    [ApiController]
    [Route("api/execution")]
    public class ExecutionController : ControllerBase
    {
        private readonly ProcessEngine _engine;
        private readonly AppDbContext _context;

        public ExecutionController(ProcessEngine engine, AppDbContext context)
        {
            _engine = engine;
            _context = context;
        }

        [HttpPost("start/{modelId}")]
        public async Task<IActionResult> Start(long modelId)
        {
            var instanceId = await _engine.StartProcess(modelId);
            return Ok(new { instanceId });
        }

        [HttpPost("task/{taskId}/complete")]
        public async Task<IActionResult> Complete(long taskId)
        {
            await _engine.CompleteTask(taskId);
            return Ok();
        }

        [HttpGet("instances")]
        public async Task<IActionResult> Instances()
        {
            var list = await _context.ProcessInstances
                .Include(i => i.ProcessModel)
                .OrderByDescending(i => i.StartedAt)
                .Select(i => new { i.Id, ModelName = i.ProcessModel.Name, i.Status, i.StartedAt, i.CompletedAt })
                .ToListAsync();
            return Ok(list);
        }

        [HttpGet("instances/{id}/tasks")]
        public async Task<IActionResult> Tasks(long id)
        {
            var tasks = await _context.ProcessTasks
                .Where(t => t.ProcessInstanceId == id)
                .OrderBy(t => t.CreatedAt)
                .Select(t => new { t.Id, t.ElementId, t.TaskName, t.AssigneeRole, t.Status, t.CreatedAt, t.CompletedAt })
                .ToListAsync();
            return Ok(tasks);
        }
    }
}
