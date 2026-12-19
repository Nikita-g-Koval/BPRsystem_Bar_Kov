namespace BPRsystem_Bar_Kov.Models
{
    public class ProcessModel
    {
        public long Id { get; set; }
        public string Name { get; set; } = string.Empty; // Название процесса
        public string BpmnXml { get; set; } = string.Empty; // Сам XML из редактора
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public int Version { get; set; } = 1;
        public long? ParentId { get; set; } // Ссылка на ID предыдущей верисии
        public ProcessModel? Parent { get; set; } // Навигациоонное свойство
        public bool IsAutoSave { get; set; } = false; //Является ли версия автосохранением?
        public string? Label { get; set; } //Пользователь сам дает новое название версии
        public bool IsImportant { get; set; } = false; //Степень важности версии
    }
}
