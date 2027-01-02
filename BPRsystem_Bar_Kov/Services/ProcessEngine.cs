using BPRsystem_Bar_Kov.Data;
using BPRsystem_Bar_Kov.Models;
using Microsoft.EntityFrameworkCore;
using System.Xml.Linq;

namespace BPRsystem_Bar_Kov.Services
{
    public class ProcessEngine
    {
        private readonly AppDbContext _context;
        public ProcessEngine(AppDbContext context) { _context = context; }

        public async Task<long> StartProcess(long modelId)
        {
            var model = await _context.ProcessModels.FindAsync(modelId)
                ?? throw new Exception("Схема не найдена");

            // 1. Создать экземпляр
            var instance = new ProcessInstance
            {
                ProcessModelId = modelId,
                Status = "Running"
            };
            _context.ProcessInstances.Add(instance);
            await _context.SaveChangesAsync();

            // 2. Найти StartEvent в XML и перейти к следующему элементу
            var nextElement = FindStartNext(model.BpmnXml);
            if (!string.IsNullOrEmpty(nextElement.id))
            {
                await CreateTaskForElement(instance.Id, nextElement, model.BpmnXml);
            }

            return instance.Id;
        }

        public async Task CompleteTask(long taskId)
        {
            var task = await _context.ProcessTasks.FindAsync(taskId)
                ?? throw new Exception("Задача не найдена");

            task.Status = "Done";
            task.CompletedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            // Найти следующий элемент по XML экземпляра
            var instance = await _context.ProcessInstances
                .Include(i => i.ProcessModel)
                .FirstAsync(i => i.Id == task.ProcessInstanceId);

            var next = FindNextElement(instance.ProcessModel.BpmnXml, task.ElementId);
            if (string.IsNullOrEmpty(next.id))
            {
                // Конец процесса
                instance.Status = "Completed";
                instance.CompletedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
                return;
            }

            await CreateTaskForElement(instance.Id, next, instance.ProcessModel.BpmnXml);
        }

        private async Task CreateTaskForElement(long instanceId, (string id, string name, string? role) element, string xml)
        {
            // Если элемента нет (например, достигли EndEvent) — ничего не создаём
            if (string.IsNullOrEmpty(element.id)) return;

            // Проверяем, не является ли элемент конечным событием (EndEvent)
            if (IsEndEvent(xml, element.id))
            {
                var instance = await _context.ProcessInstances.FindAsync(instanceId);
                if (instance != null)
                {
                    instance.Status = "Completed";
                    instance.CompletedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                }
                return;
            }

            // Создаём задачу
            var task = new ProcessTask
            {
                ProcessInstanceId = instanceId,
                ElementId = element.id,
                TaskName = element.name,
                AssigneeRole = element.role,
                Status = "Pending"
            };

            _context.ProcessTasks.Add(task);
            await _context.SaveChangesAsync();
        }

        private bool IsEndEvent(string xml, string elementId)
        {
            var doc = XDocument.Parse(xml);
            XNamespace bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
            return doc.Descendants(bpmn + "endEvent")
                .Any(e => e.Attribute("id")?.Value == elementId);
        }

        private (string id, string name, string? role) FindStartNext(string xml)
        {
            var doc = XDocument.Parse(xml);
            XNamespace bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
            XNamespace bpr = "http://bprsystem.local/schema/bpr";

            var start = doc.Descendants(bpmn + "startEvent").FirstOrDefault();
            if (start == null) return default;

            var startId = start.Attribute("id")?.Value;
            var flow = doc.Descendants(bpmn + "sequenceFlow")
                .FirstOrDefault(f => f.Attribute("sourceRef")?.Value == startId);
            var targetId = flow?.Attribute("targetRef")?.Value;

            return ExtractElement(doc, bpmn, bpr, targetId);
        }

        private (string id, string name, string? role) FindNextElement(string xml, string currentId)
        {
            var doc = XDocument.Parse(xml);
            XNamespace bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
            XNamespace bpr = "http://bprsystem.local/schema/bpr";

            var flow = doc.Descendants(bpmn + "sequenceFlow")
                .FirstOrDefault(f => f.Attribute("sourceRef")?.Value == currentId);
            var targetId = flow?.Attribute("targetRef")?.Value;

            return ExtractElement(doc, bpmn, bpr, targetId);
        }

        private (string id, string name, string? role) ExtractElement(XDocument doc, XNamespace bpmn, XNamespace bpr, string? id)
        {
            if (id == null) return default;
            var el = doc.Descendants().FirstOrDefault(e => e.Attribute("id")?.Value == id);
            if (el == null) return default;

            var name = el.Attribute("name")?.Value ?? id;
            var role = el.Attribute(bpr + "resourceRole")?.Value;
            return (id, name, role);
        }
    }
}
