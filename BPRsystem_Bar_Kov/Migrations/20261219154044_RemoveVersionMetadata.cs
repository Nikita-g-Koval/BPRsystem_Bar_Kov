using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BPRsystem_Bar_Kov.Migrations
{
    /// <inheritdoc />
    public partial class RemoveVersionMetadata : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsAutoSave",
                table: "ProcessModels");

            migrationBuilder.DropColumn(
                name: "IsImportant",
                table: "ProcessModels");

            migrationBuilder.DropColumn(
                name: "Label",
                table: "ProcessModels");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsAutoSave",
                table: "ProcessModels",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "IsImportant",
                table: "ProcessModels",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Label",
                table: "ProcessModels",
                type: "text",
                nullable: true);
        }
    }
}
