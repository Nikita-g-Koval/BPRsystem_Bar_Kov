using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BPRsystem_Bar_Kov.Controllers
{
    [ApiController]
    [Route("api/report")]
    public class ReportController : ControllerBase
    {
        private readonly ReportPdfGenerator _generator;
        private readonly AppDbContext _context;

        public ReportController(ReportPdfGenerator generator, AppDbContext context)
        {
            _generator = generator;
            _context = context;
        }

        [HttpGet("test")]
        public IActionResult Test()
        {
            var pdf = _generator.GenerateTestReport("Тестовый отчёт");
            return File(pdf, "application/pdf", "test-report.pdf");
        }

        [HttpGet("metrics/{processId:long}")]
        public async Task<IActionResult> MetricsReport(long processId)
        {
            var process = await _context.ProcessModels.FindAsync(processId);
            if (process == null) return NotFound("Схема не найдена");

            var history = await _context.DiagramMetrics
                .Where(m => m.ProcessModelId == processId)
                .OrderBy(m => m.RecordedAt)
                .Select(m => new MetricSnapshotDto
                {
                    TotalDuration = m.TotalDuration,
                    TotalCost = m.TotalCost,
                    TaskCount = m.TaskCount,
                    BottleneckName = m.BottleneckName,
                    BottleneckDuration = m.BottleneckDuration,
                    RecordedAt = m.RecordedAt
                })
                .ToListAsync();

            // Узкие места: последнего снимка
            var bottlenecks = new List<BottleneckDto>();
            var last = history.LastOrDefault();
            if (last != null && !string.IsNullOrEmpty(last.BottleneckName) && last.BottleneckDuration > 0)
            {
                bottlenecks.Add(new BottleneckDto
                {
                    Name = last.BottleneckName,
                    Duration = last.BottleneckDuration
                });
            }

            var pdf = _generator.GenerateMetricsReport(
                process.Name, process.Version, history, bottlenecks);

            return File(pdf, "application/pdf", $"report_{process.Name}_V{process.Version}.pdf");
        }
    }
}