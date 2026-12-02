namespace BPRsystem_Bar_Kov.Models
{
    public class CompanyUser
    {
        public long Id { get; set; }

        public long CompanyId { get; set; }
        public Company Company { get; set; } = null!;

        public long UserId { get; set; }
        public User User { get; set; } = null!;

        // Роль пользователя в конкретной компании
        public long RoleId { get; set; }
        public Role Role { get; set; } = null!;
    }
}
