namespace BPRsystem_Bar_Kov.Models
{
    public class DiagramMetric
    {
        public long Id { get; set; }

        // Ссылка на схему (версию), к которой относится снимок
        public long ProcessModelId { get; set; }
        public ProcessModel ProcessModel { get; set; } = null!;

        public double TotalDuration { get; set; } // минуты
        public double TotalCost { get; set; } // рубли
        public int TaskCount { get; set; } // кол-во задач

        // Bottleneck
        public string? BottleneckName { get; set; }
        public double BottleneckDuration { get; set; }

        public DateTime RecordedAt { get; set; } = DateTime.UtcNow;
    }
}
