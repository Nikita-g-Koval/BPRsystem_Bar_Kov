using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Services;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Infrastructure;


var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllersWithViews();
// Подключение к postgreSQL
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

// Лицензия QuestPDF
QuestPDF.Settings.License = LicenseType.Community;
builder.Services.AddSingleton<ReportPdfGenerator>();

//Для сохранения графиков в пнг (пдф) формате 
builder.Services.AddSingleton<MetricsChartRenderer>();

// Движок процессов
builder.Services.AddScoped<ProcessEngine>();

var app = builder.Build();

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
    // The default HSTS value is 30 days. You may want to change this for production scenarios, see https://aka.ms/aspnetcore-hsts.
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseRouting();

app.UseAuthorization();

app.MapStaticAssets();

//app.UseStaticFiles();

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}")
    .WithStaticAssets();


app.Run();
