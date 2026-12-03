namespace BPRsystem_Bar_Kov.Models
{
    public class ProcessModel
    {
        public long Id { get; set; }
        public string Name { get; set; } = string.Empty; // Название процесса
        public string BpmnXml { get; set; } = string.Empty; // Сам XML из редактора
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
