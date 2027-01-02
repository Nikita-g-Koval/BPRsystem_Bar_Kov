namespace BPRsystem_Bar_Kov.Models
{
    public class ProcessTask
    {
        public long Id { get; set; }
        public long ProcessInstanceId { get; set; }
        public ProcessInstance ProcessInstance { get; set; } = null!;

        public string ElementId { get; set; } = string.Empty; // ID из BPMN
        public string TaskName { get; set; } = string.Empty;
        public string? AssigneeRole { get; set; } // из bpr:resourceRole
        public string Status { get; set; } = "Pending"; // Pending / Done

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? CompletedAt { get; set; }
    }
}
