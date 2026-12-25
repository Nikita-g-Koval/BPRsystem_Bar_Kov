namespace BPRsystem_Bar_Kov.Helpers
{
    namespace BPRsystem_Bar_Kov.Helpers
    {
        public static class DiagramTreeHelper
        {
            /// <summary>
            /// Находит корневой ID ветки версий (по ParentId до корня).
            /// </summary>
            public static long FindRoot(long id, Dictionary<long, long?> parentLookup)
            {
                var cur = id;
                var guard = 0;
                while (guard++ < 10_000)
                {
                    if (!parentLookup.TryGetValue(cur, out var p) || p == null) return cur;
                    cur = p.Value;
                }
                return cur;
            }
        }
    }
}
