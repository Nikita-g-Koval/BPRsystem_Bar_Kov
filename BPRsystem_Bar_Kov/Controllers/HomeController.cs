using BPRsystem_Bar_Kov.Models;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics;

namespace BPRsystem_Bar_Kov.Controllers
{
    public class HomeController : Controller
    {
        public IActionResult Index()
        {
            return View();
        }

        public IActionResult Entry()
        {
            return View();
        }

        public IActionResult Privacy()
        {
            return View();
        }

        public IActionResult Processes()
        {
            return View();
        }
        public IActionResult Reengineering()
        {
            return View();
        }

        [ResponseCache(Duration = 0, Location = ResponseCacheLocation.None, NoStore = true)]
        public IActionResult Error()
        {
            return View(new ErrorViewModel { RequestId = Activity.Current?.Id ?? HttpContext.TraceIdentifier });
        }
    }
}
