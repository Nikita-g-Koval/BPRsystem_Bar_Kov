using Microsoft.AspNetCore.Mvc;

namespace BPRsystem_Bar_Kov.Controllers
{
    public class MetricsController : Controller
    {
        public IActionResult Index()
        {
            return View();
        }
    }
}
