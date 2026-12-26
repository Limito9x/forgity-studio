using System.Text.Json;
using Automation.Pipeline.Infrastructure.Persistence;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;

namespace Automation.Pipeline.Features.Templates;

public record TemplateContainerMemberDto(
    Guid PipelineVersionId,
    string Slug,
    string PipelineKind,
    int VersionNumber,
    string GraphHash,
    string Role,
    int SortOrder,
    string? DagYaml = null,
    JsonDocument? DagBundleJson = null,
    string QuotaMode = "PerItem",
    int QuotaCost = 1
);

public record TemplateContainerDetailDto(
    Guid TemplatePackageId,
    string Title,
    string Slug,
    string? Description,
    string Category,
    int VersionNumber,
    Guid? SupersedesId,
    DateTimeOffset? ArchivedAt,
    long TotalAssetBytes,
    int? DefaultQuotaLimit,
    Guid? PrimaryMasterVersionId,
    List<TemplateContainerMemberDto> Members,
    List<TemplateConstantDeclarationDto> Constants,
    JsonDocument? PaletteNodesJson,
    JsonDocument ContainerManifestJson,
    DateTimeOffset CreatedAt
);

public class GetTemplateContainerByIdEndpoint(PipelineDbContext db)
    : EndpointWithoutRequest<TemplateContainerDetailDto>
{
    public override void Configure()
    {
        Get("containers/{id:guid}");
        AllowAnonymous();
        Group<TemplatesGroup>();
        Description(b => b.WithSummary("Get Template Package Container details including relational members and manifest"));
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var id = Route<Guid>("id");

        var pkg = await db.TemplatePackages
            .AsNoTracking()
            .Include(p => p.PrimaryMasterVersion)
            .Include(p => p.Members)
                .ThenInclude(m => m.PipelineVersion)
            .FirstOrDefaultAsync(p => p.Id == id, ct);

        var isAuthenticated = User.Identity?.IsAuthenticated == true;
        if (pkg is null || (!isAuthenticated && (!pkg.IsPublic || pkg.ArchivedAt != null)))
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        var members = pkg.Members
            .OrderBy(m => m.SortOrder)
            .Select(m => new TemplateContainerMemberDto(
                m.PipelineVersionId,
                m.PipelineVersion.Slug,
                m.PipelineVersion.PipelineKind,
                m.PipelineVersion.VersionNumber,
                m.PipelineVersion.GraphHash,
                m.Role,
                m.SortOrder,
                null,
                m.PipelineVersion.DagBundleJson,
                m.QuotaMode,
                m.QuotaCost
            ))
            .ToList();

        if (members.Count == 0 && pkg.PrimaryMasterVersion is not null)
        {
            members.Add(new TemplateContainerMemberDto(
                pkg.PrimaryMasterVersion.Id,
                pkg.PrimaryMasterVersion.Slug,
                pkg.PrimaryMasterVersion.PipelineKind,
                pkg.PrimaryMasterVersion.VersionNumber,
                pkg.PrimaryMasterVersion.GraphHash,
                "master",
                0,
                null,
                pkg.PrimaryMasterVersion.DagBundleJson
            ));
        }

        var constants = CloudTemplateClaimHelper.ExtractConstants(pkg.ContainerManifestJson);

        var resolvedSlug = !string.IsNullOrWhiteSpace(pkg.Slug)
            ? pkg.Slug
            : System.Text.RegularExpressions.Regex.Replace(
                pkg.Title.Trim().ToLowerInvariant(),
                @"[^a-z0-9]+",
                "-"
            ).Trim('-');

        await Send.OkAsync(new TemplateContainerDetailDto(
            pkg.Id,
            pkg.Title,
            string.IsNullOrEmpty(resolvedSlug) ? "template" : resolvedSlug,
            pkg.Description,
            pkg.Category,
            pkg.VersionNumber,
            pkg.SupersedesId,
            pkg.ArchivedAt,
            pkg.TotalAssetBytes,
            pkg.DefaultQuotaLimit,
            pkg.PrimaryMasterVersionId,
            members,
            constants,
            CloudTemplateClaimHelper.ExtractPaletteNodes(pkg.ContainerManifestJson),
            pkg.ContainerManifestJson,
            pkg.CreatedAt
        ), ct);
    }
}
