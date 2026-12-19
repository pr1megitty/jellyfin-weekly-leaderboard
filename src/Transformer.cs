using System.Reflection;
using System.Text.Json.Serialization;

namespace Jellyfin.Plugin.WeeklyLeaderboard;

public class PatchRequestPayload
{
    [JsonPropertyName("contents")]
    public string? Contents { get; set; }
}

public static class Transformer
{
    private const string Marker = "id=\"weekly-leaderboard\"";

    private static readonly Lazy<string> Script = new(LoadScript);

    /// <summary>
    /// Called by File Transformation for files matching "index.html". Anything that is not a real
    /// HTML page (or already has the script) is returned exactly as received.
    /// </summary>
    public static string Inject(PatchRequestPayload payload)
    {
        string? original = payload.Contents;
        if (string.IsNullOrEmpty(original) || original.Contains(Marker, StringComparison.Ordinal))
        {
            return original!;
        }

        int index = original.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        return index < 0 ? original : original.Insert(index, "<script " + Marker + ">" + Script.Value + "</script>");
    }

    private static string LoadScript()
    {
        Assembly assembly = typeof(Transformer).Assembly;
        string name = assembly.GetManifestResourceNames().First(n => n.EndsWith("leaderboard.js", StringComparison.Ordinal));
        using Stream stream = assembly.GetManifestResourceStream(name)!;
        using StreamReader reader = new(stream);
        return reader.ReadToEnd();
    }
}
