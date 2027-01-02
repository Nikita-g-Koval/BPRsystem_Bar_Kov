namespace BPRsystem_Bar_Kov.Models
{
    public class ProcessInstance
    {
        public long Id { get; set; }
        public long ProcessModelId { get; set; }
        public ProcessModel ProcessModel { get; set; } = null!;
        public string Status { get; set; } = "Running"; // Running / Completed / Cancelled
        public DateTime StartedAt { get; set; } = DateTime.UtcNow;
        public DateTime? CompletedAt { get; set; }

        public ICollection<ProcessTask> Tasks { get; set; } = new List<ProcessTask>();
    }
}
