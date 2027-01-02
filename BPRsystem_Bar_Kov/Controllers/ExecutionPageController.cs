using Microsoft.AspNetCore.Mvc;

namespace BPRsystem_Bar_Kov.Controllers
{
    public class ExecutionPageController : Controller
    {
        public IActionResult Index()
        {
            return View();
        }
    }
}
