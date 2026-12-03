using Microsoft.EntityFrameworkCore;
using BPRsystem_Bar_Kov.Models;
namespace BPRsystem_Bar_Kov.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        // Таблицы в базе данных (ваши модели)
        public DbSet<User> Users { get; set; }
        public DbSet<Company> Companies { get; set; }
        public DbSet<Role> Roles { get; set; }
        public DbSet<CompanyUser> CompanyUsers { get; set; }
        public DbSet<ProcessModel> ProcessModels { get; set; }
    }
}
