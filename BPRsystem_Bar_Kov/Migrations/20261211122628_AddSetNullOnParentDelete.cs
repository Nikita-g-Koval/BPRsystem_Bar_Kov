using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BPRsystem_Bar_Kov.Migrations
{
    /// <inheritdoc />
    public partial class AddSetNullOnParentDelete : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ProcessModels_ProcessModels_ParentId",
                table: "ProcessModels");

            migrationBuilder.AddForeignKey(
                name: "FK_ProcessModels_ProcessModels_ParentId",
                table: "ProcessModels",
                column: "ParentId",
                principalTable: "ProcessModels",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ProcessModels_ProcessModels_ParentId",
                table: "ProcessModels");

            migrationBuilder.AddForeignKey(
                name: "FK_ProcessModels_ProcessModels_ParentId",
                table: "ProcessModels",
                column: "ParentId",
                principalTable: "ProcessModels",
                principalColumn: "Id");
        }
    }
}
