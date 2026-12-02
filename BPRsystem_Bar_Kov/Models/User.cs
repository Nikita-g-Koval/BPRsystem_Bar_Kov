namespace BPRsystem_Bar_Kov.Models
{
    public class User
    {
        public long Id { get; set; }
        public string LastName { get; set; } = string.Empty;
        public string FirstName { get; set; } = string.Empty;
        public string? MiddleName { get; set; } // ? значит, что поле необязательное
        public string Email { get; set; } = string.Empty;
        public string Phone { get; set; } = string.Empty;
        public string Login { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;

        // Внешний ключ на глобальную роль (может быть null)
        public long? GlobalRoleId { get; set; }
        public Role? GlobalRole { get; set; }

        // Связь с компаниями (многие ко многим через CompanyUser)
        public ICollection<CompanyUser> CompanyUsers { get; set; } = new List<CompanyUser>();
    }
}
