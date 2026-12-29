using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace BPRsystem_Bar_Kov.Services
{
    public class MetricSnapshotDto
    {
        public double TotalDuration { get; set; }
        public double TotalCost { get; set; }
        public int TaskCount { get; set; }
        public string? BottleneckName { get; set; }
        public double BottleneckDuration { get; set; }
        public DateTime RecordedAt { get; set; }
    }

    public class BottleneckDto
    {
        public string Name { get; set; } = "";
        public string? Department { get; set; }
        public double Duration { get; set; }
    }

    public class ReportPdfGenerator
    {
        private readonly MetricsChartRenderer _chartRenderer;

        public ReportPdfGenerator(MetricsChartRenderer chartRenderer)
        {
            _chartRenderer = chartRenderer;
        }
        public byte[] GenerateTestReport(string title)
        {
            var document = Document.Create(container =>
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4.Portrait());
                    page.Margin(2, Unit.Centimetre);
                    page.PageColor(Colors.White);
                    page.DefaultTextStyle(x => x.FontSize(11));

                    page.Header()
                        .Text(title)
                        .SemiBold().FontSize(18).FontColor(Colors.Blue.Darken2);

                    page.Content()
                        .PaddingVertical(1, Unit.Centimetre)
                        .Column(column =>
                        {
                            column.Spacing(12);
                            column.Item().Text("Тестовый отчёт. Если вы это видите — QuestPDF работает.");
                        });

                    page.Footer()
                        .AlignCenter()
                        .Text(text =>
                        {
                            text.Span("Стр. ");
                            text.CurrentPageNumber();
                            text.Span(" / ");
                            text.TotalPages();
                        });
                });
            });

            return document.GeneratePdf();
        }

        public byte[] GenerateMetricsReport(
    string diagramName,
    int version,
    List<MetricSnapshotDto> history,
    List<BottleneckDto> bottlenecks)
        {
            var last = history.LastOrDefault();

            var document = Document.Create(container =>
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4.Portrait());
                    page.Margin(2, Unit.Centimetre);
                    page.PageColor(Colors.White);
                    page.DefaultTextStyle(x => x.FontSize(10));

                    // ===== Шапка =====
                    page.Header().Column(headerCol =>
                    {
                        headerCol.Item()
                            .Text($"Отчёт по схеме: {diagramName} V{version}")
                            .SemiBold().FontSize(18).FontColor(Colors.Black);

                        headerCol.Item().PaddingTop(4)
                            .Text($"Сформирован: {DateTime.Now:dd.MM.yyyy HH:mm}")
                            .FontSize(9).FontColor(Colors.Grey.Darken1);
                    });

                    page.Content()
                        .PaddingVertical(1, Unit.Centimetre)
                        .Column(column =>
                        {
                            column.Spacing(16);

                            // ===== KPI =====
                            column.Item().ShowEntire().Column(kpi =>
                            {
                                kpi.Item().Text("Ключевые показатели")
                                    .Bold().FontSize(14).FontColor(Colors.Black);

                                if (last != null)
                                {
                                    kpi.Item().PaddingTop(6).Row(row =>
                                    {
                                        row.Spacing(10);

                                        KpiCard(row.RelativeItem(), "Длительность цикла",
                                            $"{last.TotalDuration} мин.");
                                        KpiCard(row.RelativeItem(), "Стоимость",
                                            $"{last.TotalCost} руб.");
                                        KpiCard(row.RelativeItem(), "Количество задач",
                                            $"{last.TaskCount}");
                                    });
                                }
                                else
                                {
                                    kpi.Item().PaddingTop(6).Text("Нет данных метрик.").Italic()
                                        .FontColor(Colors.Grey.Darken1);
                                }
                            });

                            // ===== График =====
                            if (history.Any())
                            {
                                column.Item().ShowEntire().Column(chartCol =>
                                {
                                    chartCol.Item().Text("График истории метрик")
                                        .Bold().FontSize(14).FontColor(Colors.Black);

                                    var chartBytes = _chartRenderer.RenderHistoryChart(history);
                                    chartCol.Item().PaddingTop(6).Image(chartBytes).FitWidth();
                                });
                            }

                            // ===== История метрик =====
                            if (history.Any())
                            {
                                column.Item().ShowEntire().Column(histCol =>
                                {
                                    histCol.Item().Text("История метрик")
                                        .Bold().FontSize(14).FontColor(Colors.Black);

                                    histCol.Item().PaddingTop(6).Table(table =>
                                    {
                                        table.ColumnsDefinition(columns =>
                                        {
                                            columns.RelativeColumn(2);
                                            columns.RelativeColumn(1);
                                            columns.RelativeColumn(1);
                                            columns.RelativeColumn(1);
                                        });

                                        table.Header(header =>
                                        {
                                            HeaderCell(header.Cell(), "Дата", false);
                                            HeaderCell(header.Cell(), "Длит., мин.", true);
                                            HeaderCell(header.Cell(), "Стоим., руб.", true);
                                            HeaderCell(header.Cell(), "Задач", true);
                                        });

                                        var index = 0;
                                        foreach (var h in history)
                                        {
                                            var bg = index % 2 == 0 ? Colors.Grey.Lighten4 : Colors.White;

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).Text(h.RecordedAt.ToLocalTime().ToString("dd.MM.yyyy HH:mm")).FontSize(9);

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).AlignRight().Text($"{h.TotalDuration}").FontSize(9);

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).AlignRight().Text($"{h.TotalCost}").FontSize(9);

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).AlignRight().Text($"{h.TaskCount}").FontSize(9);

                                            index++;
                                        }
                                    });
                                });
                            }

                            // ===== Узкие места =====
                            if (bottlenecks.Any())
                            {
                                column.Item().ShowEntire().Column(bnCol =>
                                {
                                    bnCol.Item().Text("Узкие места")
                                        .Bold().FontSize(14).FontColor(Colors.Black);

                                    bnCol.Item().PaddingTop(6).Table(table =>
                                    {
                                        table.ColumnsDefinition(columns =>
                                        {
                                            columns.RelativeColumn(3);
                                            columns.RelativeColumn(2);
                                            columns.RelativeColumn(1);
                                        });

                                        table.Header(header =>
                                        {
                                            HeaderCell(header.Cell(), "Задача", false);
                                            HeaderCell(header.Cell(), "Отдел", false);
                                            HeaderCell(header.Cell(), "Ожидание", true);
                                        });

                                        var sorted = bottlenecks.OrderByDescending(x => x.Duration).ToList();
                                        for (int i = 0; i < sorted.Count; i++)
                                        {
                                            var b = sorted[i];
                                            var bg = i == 0 ? Colors.Red.Lighten5 : Colors.White;

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).Text(b.Name).FontSize(9);

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).Text(b.Department ?? "—").FontSize(9);

                                            table.Cell().Background(bg).BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten1)
                                                .Padding(6).AlignRight()
                                                .Text($"{b.Duration} мин.")
                                                .SemiBold().FontSize(9)
                                                .FontColor(i == 0 ? Colors.Red.Darken2 : Colors.Grey.Darken2);
                                        }
                                    });
                                });
                            }
                        });

                    page.Footer()
                        .AlignCenter()
                        .Text(text =>
                        {
                            text.Span("Стр. ");
                            text.CurrentPageNumber();
                            text.Span(" / ");
                            text.TotalPages();
                        });
                });
            });

            return document.GeneratePdf();
        }

        // ===== Вспомогательные методы =====

        private static void KpiCard(IContainer container, string label, string value)
        {
            container
                .Border(1).BorderColor(Colors.Grey.Lighten2)
                .Background(Colors.Grey.Lighten5)
                .Padding(12)
                .Column(col =>
                {
                    col.Item().Text(label).FontSize(9).FontColor(Colors.Grey.Darken1);
                    col.Item().PaddingTop(4).Text(value).FontSize(16).SemiBold()
                        .FontColor(Colors.Blue.Darken2);
                });
        }

        private static void HeaderCell(IContainer container, string text, bool alignRight)
        {
            var c = container
                .Background(Colors.Blue.Darken2)
                .Padding(6);

            if (alignRight)
                c.AlignRight().Text(text).FontSize(9).SemiBold().FontColor(Colors.White);
            else
                c.Text(text).FontSize(9).SemiBold().FontColor(Colors.White);
        }
    }
}