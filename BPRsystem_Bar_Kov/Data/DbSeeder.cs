using BPRsystem_Bar_Kov.Models;

namespace BPRsystem_Bar_Kov.Data
{
    public static class DbSeeder
    {
        public static async Task SeedRolesAsync(AppDbContext context)
        {
            // Если роли уже есть — ничего не делаем
            if (context.Roles.Any()) return;

            var roles = new List<Role>
            {
                new Role { Name = "Сотрудник", Description = "Исполнитель задач нижнего уровня" },
                new Role { Name = "Менеджер", Description = "Согласует задачи, управляет процессом" },
                new Role { Name = "Директор", Description = "Финальное утверждение" },
                new Role { Name = "HR", Description = "Кадровые вопросы" },
                new Role { Name = "Система", Description = "Автоматические шаги (ServiceTask)" }
            };

            context.Roles.AddRange(roles);
            await context.SaveChangesAsync();
        }
    }
}
