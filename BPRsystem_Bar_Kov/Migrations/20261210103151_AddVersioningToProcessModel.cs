using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BPRsystem_Bar_Kov.Migrations
{
    /// <inheritdoc />
    public partial class AddVersioningToProcessModel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "ParentId",
                table: "ProcessModels",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "ProcessModels",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_ProcessModels_ParentId",
                table: "ProcessModels",
                column: "ParentId");

            migrationBuilder.AddForeignKey(
                name: "FK_ProcessModels_ProcessModels_ParentId",
                table: "ProcessModels",
                column: "ParentId",
                principalTable: "ProcessModels",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ProcessModels_ProcessModels_ParentId",
                table: "ProcessModels");

            migrationBuilder.DropIndex(
                name: "IX_ProcessModels_ParentId",
                table: "ProcessModels");

            migrationBuilder.DropColumn(
                name: "ParentId",
                table: "ProcessModels");

            migrationBuilder.DropColumn(
                name: "Version",
                table: "ProcessModels");
        }
    }
}
