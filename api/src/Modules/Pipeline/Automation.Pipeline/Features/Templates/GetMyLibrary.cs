using Automation.Pipeline.Infrastructure.Persistence;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;

namespace Automation.Pipeline.Features.Templates;

public class GetMyLibraryEndpoint(PipelineDbContext db)
    : EndpointWithoutRequest<List<TemplateLibraryItemDto>>
{
    public override void Configure()
    {
        Get("my-library");
        AllowAnonymous();
        Group<TemplatesGroup>();
        Description(b => b.WithSummary("List all subscribed templates in user's library"));
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var machineKey = Query<string>("machineKey", isRequired: false);
        if (string.IsNullOrWhiteSpace(machineKey))
        {
            machineKey = HttpContext.Request.Headers["X-Machine-Key"].FirstOrDefault();
        }
        var ownerUserId = CloudTemplateClaimHelper.GetOwnerUserId(User);

        if (string.IsNullOrWhiteSpace(machineKey) && ownerUserId == Guid.Empty)
        {
            await Send.OkAsync([], ct);
            return;
        }

        var query = db
            .TemplateLibraryItems.AsNoTracking()
            .Include(x => x.TemplatePackage)
                .ThenInclude(t => t.PrimaryMasterVersion)
            .Where(x => x.PeriodKey == "lifetime");

        if (!string.IsNullOrWhiteSpace(machineKey))
        {
            var trimmedKey = machineKey.Trim();
            query =
                ownerUserId != Guid.Empty
                    ? query.Where(x => x.MachineKey == trimmedKey || x.OwnerUserId == ownerUserId)
                    : query.Where(x => x.MachineKey == trimmedKey);
        }
        else
        {
            query = query.Where(x => x.OwnerUserId == ownerUserId);
        }

        var items = await query.OrderByDescending(x => x.AddedAt).ToListAsync(ct);

        var result = items
            .Select(x =>
            {
                var effectiveMaxRuns = x.MaxRuns ?? x.TemplatePackage.DefaultQuotaLimit;
                var remaining = effectiveMaxRuns.HasValue
                    ? Math.Max(0, effectiveMaxRuns.Value - x.UsedRuns)
                    : (int?)null;
                return new TemplateLibraryItemDto(
                    x.Id,
                    x.TemplatePackageId,
                    x.TemplatePackage.PrimaryMasterVersionId,
                    x.TemplatePackage.Title,
                    x.TemplatePackage.Description,
                    x.TemplatePackage.Category,
                    x.TemplatePackage.QuotaStrategy,
                    x.UsedRuns,
                    effectiveMaxRuns,
                    remaining,
                    x.AddedAt,
                    [],
                    []
                );
            })
            .ToList();

        await Send.OkAsync(result, ct);
    }
}
