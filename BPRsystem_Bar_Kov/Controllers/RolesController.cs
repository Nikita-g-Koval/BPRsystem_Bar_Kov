using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BPRsystem_Bar_Kov.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class RolesController : ControllerBase
    {
        private readonly AppDbContext _context;

        public RolesController(AppDbContext context)
        {
            _context = context;
        }

        [HttpGet]
        public async Task < IActionResult > GetRoles()
        {
            var roles = await _context.Roles
                .OrderBy(r => r.Name)
                .Select(r => new {r.Id, r.Name, r.Description})
                .ToListAsync();
            return Ok(roles);
        }

        [HttpPost]
        public async Task<IActionResult> CreateRole([FromBody] CreateRoleRequest request)
        {
            if (string.IsNullOrEmpty(request.Name)) 
                return BadRequest("Название роли не может быть пустым");

            var exists = await _context.Roles.AnyAsync(r => r.Name == request.Name);
            if (exists) return BadRequest($"Роли с именем {request.Name} уже существует");

            var role = new Role { Name = request.Name.Trim(), Description = request.Descriprion };
            _context.Roles.Add(role);
            await _context.SaveChangesAsync();

            return Ok(new {role.Id, role.Name, role.Description});
        }

    }

    public class CreateRoleRequest
    {
        public string Name { get; set; }
        public string? Descriprion { get; set; }
    }
}
