using SkiaSharp;

namespace BPRsystem_Bar_Kov.Services
{
    public class MetricsChartRenderer
    {
        public byte[] RenderHistoryChart(List<MetricSnapshotDto> history)
        {
            const int width = 1000;
            const int height = 360;
            const int paddingLeft = 60;
            const int paddingRight = 60;
            const int paddingTop = 40;
            const int paddingBottom = 50;

            using var surface = SKSurface.Create(new SKImageInfo(width, height));
            var canvas = surface.Canvas;
            canvas.Clear(SKColors.White);

            if (history == null || history.Count == 0)
                return surface.Snapshot().Encode(SKEncodedImageFormat.Png, 100).ToArray();

            var plotLeft = paddingLeft;
            var plotRight = width - paddingRight;
            var plotTop = paddingTop;
            var plotBottom = height - paddingBottom;
            var plotWidth = plotRight - plotLeft;
            var plotHeight = plotBottom - plotTop;

            var durations = history.Select(h => (float)h.TotalDuration).ToList();
            var costs = history.Select(h => (float)h.TotalCost).ToList();

            var maxDuration = Math.Max(1f, durations.Max());
            var maxCost = Math.Max(1f, costs.Max());

            // Шрифт для текста
            using var font = new SKFont(SKTypeface.Default, 12);
            using var textPaint = new SKPaint
            {
                Color = new SKColor(80, 80, 80),
                IsAntialias = true
            };

            using var gridPaint = new SKPaint
            {
                Color = new SKColor(230, 230, 230),
                StrokeWidth = 1,
                Style = SKPaintStyle.Stroke,
                IsAntialias = true
            };
            using var axisPaint = new SKPaint
            {
                Color = new SKColor(120, 120, 120),
                StrokeWidth = 1.5f,
                Style = SKPaintStyle.Stroke,
                IsAntialias = true
            };

            // Горизонтальная сетка
            for (int i = 0; i <= 5; i++)
            {
                var y = plotTop + plotHeight * i / 5f;
                canvas.DrawLine(plotLeft, y, plotRight, y, gridPaint);
            }

            // Оси
            canvas.DrawLine(plotLeft, plotTop, plotLeft, plotBottom, axisPaint);
            canvas.DrawLine(plotLeft, plotBottom, plotRight, plotBottom, axisPaint);

            // Подписи левой оси
            for (int i = 0; i <= 5; i++)
            {
                var value = maxDuration * (5 - i) / 5f;
                var y = plotTop + plotHeight * i / 5f;
                canvas.DrawText(value.ToString("0.#"), plotLeft - 8, y + 4, font, textPaint);
            }

            // Подписи правой оси
            for (int i = 0; i <= 5; i++)
            {
                var value = maxCost * (5 - i) / 5f;
                var y = plotTop + plotHeight * i / 5f;
                canvas.DrawText(value.ToString("0.#"), plotRight + 4, y + 4, font, textPaint);
            }

            float StepX(int index) =>
                history.Count == 1
                    ? plotLeft + plotWidth / 2f
                    : plotLeft + plotWidth * index / (history.Count - 1);

            using var durPaint = new SKPaint
            {
                Color = new SKColor(40, 116, 166),
                StrokeWidth = 2.5f,
                Style = SKPaintStyle.Stroke,
                IsAntialias = true
            };
            using var durPoint = new SKPaint
            {
                Color = new SKColor(40, 116, 166),
                Style = SKPaintStyle.Fill,
                IsAntialias = true
            };

            if (history.Count > 1)
            {
                using var path = new SKPath();
                for (int i = 0; i < history.Count; i++)
                {
                    var x = StepX(i);
                    var y = plotBottom - (durations[i] / maxDuration) * plotHeight;
                    if (i == 0) path.MoveTo(x, y); else path.LineTo(x, y);
                }
                canvas.DrawPath(path, durPaint);
            }
            for (int i = 0; i < history.Count; i++)
            {
                var x = StepX(i);
                var y = plotBottom - (durations[i] / maxDuration) * plotHeight;
                canvas.DrawCircle(x, y, 4, durPoint);
            }

            using var costPaint = new SKPaint
            {
                Color = new SKColor(35, 155, 86),
                StrokeWidth = 2.5f,
                Style = SKPaintStyle.Stroke,
                IsAntialias = true
            };
            using var costPoint = new SKPaint
            {
                Color = new SKColor(35, 155, 86),
                Style = SKPaintStyle.Fill,
                IsAntialias = true
            };

            if (history.Count > 1)
            {
                using var path = new SKPath();
                for (int i = 0; i < history.Count; i++)
                {
                    var x = StepX(i);
                    var y = plotBottom - (costs[i] / maxCost) * plotHeight;
                    if (i == 0) path.MoveTo(x, y); else path.LineTo(x, y);
                }
                canvas.DrawPath(path, costPaint);
            }
            for (int i = 0; i < history.Count; i++)
            {
                var x = StepX(i);
                var y = plotBottom - (costs[i] / maxCost) * plotHeight;
                canvas.DrawCircle(x, y, 4, costPoint);
            }

            // Легенда
            using var legendRect = new SKPaint { IsAntialias = true };
            legendRect.Color = new SKColor(40, 116, 166);
            canvas.DrawRect(plotLeft, 12, 12, 12, legendRect);

            textPaint.Color = new SKColor(80, 80, 80);
            canvas.DrawText("Длительность (мин.)", plotLeft + 18, 22, font, textPaint);

            legendRect.Color = new SKColor(35, 155, 86);
            canvas.DrawRect(plotLeft + 200, 12, 12, 12, legendRect);

            canvas.DrawText("Стоимость (руб.)", plotLeft + 218, 22, font, textPaint);

            using var image = surface.Snapshot();
            using var data = image.Encode(SKEncodedImageFormat.Png, 100);
            return data.ToArray();
        }
    }
}