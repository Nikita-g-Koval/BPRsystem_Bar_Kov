using Microsoft.EntityFrameworkCore;
using BPRsystem_Bar_Kov.Models;
namespace BPRsystem_Bar_Kov.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        // Таблицы в базе данных
        public DbSet<User> Users { get; set; }
        public DbSet<Company> Companies { get; set; }
        public DbSet<Role> Roles { get; set; }
        public DbSet<CompanyUser> CompanyUsers { get; set; }
        public DbSet<ProcessModel> ProcessModels { get; set; }
        public DbSet<DiagramMetric> DiagramMetrics { get; set; }
        public DbSet<ProcessInstance> ProcessInstances { get; set; }
        public DbSet<ProcessTask> ProcessTasks { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // Настройка связи родитель-потомок
            modelBuilder.Entity<ProcessModel>()
                .HasOne(p => p.Parent)          // У схемы есть ОДИН родитель
                .WithMany()                     // У родителя может быть МНОГО детей
                .HasForeignKey(p => p.ParentId) // Внешний ключ
                .OnDelete(DeleteBehavior.SetNull); // <--- ПРИ УДАЛЕНИИ РОДИТЕЛЯ СТАВИМ NULL ВО ВНЕШНИЙ КЛЮЧ

            // Настрока связи схема-её метрика
            modelBuilder.Entity<DiagramMetric>()
                .HasOne(m => m.ProcessModel)
                .WithMany()
                .HasForeignKey(m => m.ProcessModelId)
                .OnDelete(DeleteBehavior.Cascade); // при удалении схемы удаляем и её метрики

            // Настройка уникальности имени для РОЛЕЙ
            modelBuilder.Entity<Role>()
                .HasIndex(r => r.Name)
                .IsUnique();
        }
    }
}
