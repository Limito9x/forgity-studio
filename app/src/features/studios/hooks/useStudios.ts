import { keepPreviousData } from "@tanstack/react-query";
import { createMutationHook } from "@/lib/query-utils";
import * as StudiosApi from "@/gen/endpoints/studios/studios";
import { useAuthStore } from "@/stores/authStore";

// Re-export types from @/gen/model
export type {
  StudioDto,
  CreateStudioCommand,
  UpdateStudioCommand,
  IReadOnlyListOfStudioDto,
} from "@/gen/model";

export const useStudios = (options?: { enabled?: boolean }) => {
  const accessToken = useAuthStore((s) => s.accessToken);
  return StudiosApi.useGetStudios({
    query: {
      placeholderData: keepPreviousData,
      enabled: Boolean(accessToken) && (options?.enabled ?? true),
    },
  });
};

export const useGetStudioById = (id?: string) => {
  return StudiosApi.useGetStudioById(id!, {
    query: {
      enabled: !!id,
    },
  });
};

export const useCreateStudio = createMutationHook(
  StudiosApi.useCreateStudio,
  [StudiosApi.getGetStudiosQueryKey()]
);

export const useUpdateStudio = createMutationHook(
  StudiosApi.useUpdateStudio,
  [StudiosApi.getGetStudiosQueryKey()]
);
