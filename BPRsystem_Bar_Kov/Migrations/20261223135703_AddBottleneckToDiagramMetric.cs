using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BPRsystem_Bar_Kov.Migrations
{
    /// <inheritdoc />
    public partial class AddBottleneckToDiagramMetric : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "BottleneckDuration",
                table: "DiagramMetrics",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<string>(
                name: "BottleneckName",
                table: "DiagramMetrics",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BottleneckDuration",
                table: "DiagramMetrics");

            migrationBuilder.DropColumn(
                name: "BottleneckName",
                table: "DiagramMetrics");
        }
    }
}
