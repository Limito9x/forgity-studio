using Automation.Pipeline.Domain.Entities;
using Automation.Pipeline.Infrastructure.Persistence;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;

namespace Automation.Pipeline.Features.Templates;

public record AddToLibraryRequest(
    string MachineKey = "local-workstation"
);

public class AddTemplateToLibraryEndpoint(PipelineDbContext db)
    : Endpoint<AddToLibraryRequest, TemplateLibraryItemDto>
{
    public override void Configure()
    {
        Post("{templatePackageId:guid}/add-to-library");
        AllowAnonymous();
        Group<TemplatesGroup>();
        Description(b => b.WithSummary("Add a template package to personal workstation library"));
    }

    public override async Task HandleAsync(AddToLibraryRequest req, CancellationToken ct)
    {
        var templatePackageId = Route<Guid>("templatePackageId");
        var ownerUserId = CloudTemplateClaimHelper.GetOwnerUserId(User);
        var ownerEmail = CloudTemplateClaimHelper.GetOwnerEmail(User);
        var headerMachineKey = HttpContext.Request.Headers["X-Machine-Key"].FirstOrDefault();
        var bodyMachineKey = req.MachineKey?.Trim();
        var machineKey =
            !string.IsNullOrWhiteSpace(bodyMachineKey)
            && !string.Equals(bodyMachineKey, "local-workstation", StringComparison.OrdinalIgnoreCase)
                ? bodyMachineKey
                : !string.IsNullOrWhiteSpace(headerMachineKey)
                    ? headerMachineKey.Trim()
                    : !string.IsNullOrWhiteSpace(bodyMachineKey)
                        ? bodyMachineKey
                        : "local-workstation";

        var pkg = await db
            .TemplatePackages.AsNoTracking()
            .Include(t => t.PrimaryMasterVersion)
            .FirstOrDefaultAsync(t => t.Id == templatePackageId && t.IsPublic, ct);

        if (pkg is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        var existing = await db
            .TemplateLibraryItems
            .FirstOrDefaultAsync(
                x =>
                    x.MachineKey == machineKey
                    && x.TemplatePackageId == templatePackageId
                    && x.PeriodKey == "lifetime",
                ct
            );

        if (existing is null)
        {
            existing = new TemplateLibraryItem
            {
                TemplatePackageId = templatePackageId,
                OwnerUserId = ownerUserId != Guid.Empty ? ownerUserId : null,
                OwnerEmail = ownerEmail,
                MachineKey = machineKey,
                UsedRuns = 0,
                MaxRuns = pkg.DefaultQuotaLimit,
                PeriodKey = "lifetime",
                AddedAt = DateTimeOffset.UtcNow,
            };
            db.TemplateLibraryItems.Add(existing);
            await db.SaveChangesAsync(ct);
        }
        else
        {
            var dirty = false;
            if (!existing.MaxRuns.HasValue && pkg.DefaultQuotaLimit.HasValue)
            {
                existing.MaxRuns = pkg.DefaultQuotaLimit;
                dirty = true;
            }
            if (ownerUserId != Guid.Empty && existing.OwnerUserId != ownerUserId)
            {
                existing.OwnerUserId = ownerUserId;
                dirty = true;
            }
            if (!string.IsNullOrWhiteSpace(ownerEmail) && existing.OwnerEmail != ownerEmail)
            {
                existing.OwnerEmail = ownerEmail;
                dirty = true;
            }
            if (dirty)
            {
                await db.SaveChangesAsync(ct);
            }
        }

        var remaining = existing.MaxRuns.HasValue
            ? Math.Max(0, existing.MaxRuns.Value - existing.UsedRuns)
            : (int?)null;

        await Send.OkAsync(
            new TemplateLibraryItemDto(
                existing.Id,
                pkg.Id,
                pkg.PrimaryMasterVersionId,
                pkg.Title,
                pkg.Description,
                pkg.Category,
                pkg.QuotaStrategy,
                existing.UsedRuns,
                existing.MaxRuns,
                remaining,
                existing.AddedAt,
                [],
                CloudTemplateClaimHelper.ExtractConstants(pkg.ContainerManifestJson)
            ),
            ct
        );
    }
}
