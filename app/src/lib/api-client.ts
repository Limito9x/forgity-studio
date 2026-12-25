import axios, {
  type AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
  type AxiosRequestConfig,
} from 'axios';
import { toast } from 'sonner';
import { getAuthState } from '@/stores/authStore';
import { useAppModeStore } from '@/stores/appModeStore';
import { getCurrentStudioId } from '@/features/studios/hooks/useCurrentStudio';
import qs from 'qs';

// -----------------------------------------------------------------------------
// Cấu hình base client
// -----------------------------------------------------------------------------

const defaultTauriApiUrl =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
    ? 'http://localhost:5189'
    : '';

export const AXIOS_INSTANCE = axios.create({
  baseURL: (import.meta.env.VITE_API_URL as string) || defaultTauriApiUrl,
  timeout: 15000,
  withCredentials: true, // để cookie refreshToken được gửi tự động
  paramsSerializer: (params) => qs.stringify(params, { arrayFormat: 'indices', allowDots: true }),
});

const TRANSIENT_RETRY_DELAYS_MS = [600, 1500];

function isTransientNetworkError(error: AxiosError): boolean {
  if (!error.response) return true;
  return error.response.status === 502 || error.response.status === 503 || error.response.status === 504;
}

// -----------------------------------------------------------------------------
// Queue — tạm giữ các request bị 401 trong khi đang refresh token
// -----------------------------------------------------------------------------

type QueueEntry = {
  retry: (token: string) => void;
  reject: (err: unknown) => void;
};

let isRefreshing = false;
let pendingQueue: QueueEntry[] = [];

/** Xử lý toàn bộ queue sau khi refresh xong */
function flushQueue(error: unknown, newToken: string | null) {
  pendingQueue.forEach(({ retry, reject }) =>
    newToken ? retry(newToken) : reject(error)
  );
  pendingQueue = [];
}

// -----------------------------------------------------------------------------
// Token Refresh Flow
// -----------------------------------------------------------------------------

/**
 * Gọi BE để lấy access token mới.
 * - Nếu đang refresh: queue request lại, retry sau khi có token mới.
 * - Nếu refresh thất bại: xóa token, redirect về login.
 */
async function handleTokenRefresh(
  originalRequest: InternalAxiosRequestConfig & { _retry?: boolean }
) {
  // Có request khác đang refresh → queue lại, không gọi refresh thêm lần nữa
  if (isRefreshing) {
    return new Promise((resolve, reject) => {
      pendingQueue.push({
        retry: (token) => {
          originalRequest.headers.set('Authorization', `Bearer ${token}`);
          resolve(AXIOS_INSTANCE(originalRequest));
        },
        reject,
      });
    });
  }

  originalRequest._retry = true;
  isRefreshing = true;

  try {
    const res = await AXIOS_INSTANCE.post<{ accessToken: string }>('/api/auth/refresh', {});
    const newToken = res.data?.accessToken;

    if (!newToken) throw new Error('No access token returned from refresh');

    // Cập nhật token vào store (persist tự động vào localStorage)
    getAuthState().setAccessToken(newToken);

    // Cập nhật default header cho các request tiếp theo
    AXIOS_INSTANCE.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;

    // Retry tất cả request đang chờ
    originalRequest.headers.set('Authorization', `Bearer ${newToken}`);
    flushQueue(null, newToken);
    return AXIOS_INSTANCE(originalRequest);
  } catch (err) {
    flushQueue(err, null);
    getAuthState().clearToken();
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    const requiresAuthRoute =
      path.startsWith('/admin') || path.startsWith('/account') || path.startsWith('/studio');
    if (requiresAuthRoute) {
      toast.error('Session expired. Please log in again.');
      window.location.href = '/auth/login';
    } else {
      toast.info('Session expired — continuing in Local Mode.', { id: 'session-expired-local' });
    }
    return Promise.reject(err);
  } finally {
    isRefreshing = false;
  }
}

// -----------------------------------------------------------------------------
// Xử lý lỗi API chung (non-401)
// -----------------------------------------------------------------------------

function handleApiError(status: number, data: Record<string, unknown> | null) {
  switch (status) {
    case 403:
      toast.error('You do not have permission to perform this action.', { id: 'api-error-403' });
      break;

    case 400:
    case 422: {
      // Ưu tiên hiển thị validation errors theo từng field
      const errors = data?.errors;
      if (errors && typeof errors === 'object') {
        Object.entries(errors).forEach(([field, messages]) => {
          const list = Array.isArray(messages) ? messages : [messages];
          list.forEach((msg) => toast.error(`${field}: ${msg}`, { id: `val-${field}-${msg}` }));
        });
      } else {
        const msg = (data?.title ?? data?.message ?? data?.detail ?? 'Invalid input data.') as string;
        toast.error(msg, { id: `api-error-${msg}` });
      }
      break;
    }

    default: {
      const msg = (data?.title ?? data?.message ?? data?.detail ?? 'A system error occurred.') as string;
      toast.error(msg, { id: `api-error-${msg}` });
      break;
    }
  }
}

// -----------------------------------------------------------------------------
// Device-First Machine Key header cache
// -----------------------------------------------------------------------------

const MACHINE_KEY_STORAGE = 'forgity_machine_key';
let cachedMachineKey: string | null = null;

export function setCachedMachineKey(machineKey: string | null | undefined) {
  const trimmed = machineKey?.trim() || null;
  cachedMachineKey = trimmed;
  try {
    if (trimmed) {
      localStorage.setItem(MACHINE_KEY_STORAGE, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

function getCachedMachineKey(): string | null {
  if (cachedMachineKey) return cachedMachineKey;
  try {
    cachedMachineKey = localStorage.getItem(MACHINE_KEY_STORAGE);
  } catch {
    cachedMachineKey = null;
  }
  return cachedMachineKey;
}

// -----------------------------------------------------------------------------
// Interceptor: đính kèm access token & X-Machine-Key vào mọi request (trừ refresh)
// -----------------------------------------------------------------------------

AXIOS_INSTANCE.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const isRefreshEndpoint = config.url?.includes('/api/auth/refresh');

  if (!isRefreshEndpoint) {
    const token = getAuthState().accessToken;
    if (token) config.headers.set('Authorization', `Bearer ${token}`);

    const machineKey = getCachedMachineKey();
    if (machineKey && !config.headers.has('X-Machine-Key')) {
      config.headers.set('X-Machine-Key', machineKey);
    }

    const activeStudioId = getCurrentStudioId();
    if (activeStudioId) config.headers.set('X-Studio-Id', activeStudioId);
  }

  return config;
});

// -----------------------------------------------------------------------------
// Interceptor: xử lý response lỗi
// -----------------------------------------------------------------------------

AXIOS_INSTANCE.interceptors.response.use(
  (response: AxiosResponse) => {
    if (useAppModeStore.getState().isServerUnreachable) {
      useAppModeStore.getState().setServerUnreachable(false);
    }
    return response;
  },

  async (error: AxiosError<{ extensions?: { errorCode?: string }; title?: string; message?: string }>) => {
    // Bỏ qua nếu request bị cancel
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    const originalRequest = error.config as (InternalAxiosRequestConfig & {
      _retry?: boolean;
      _transientRetryCount?: number;
    }) | undefined;

    // Thử gọi lại tối đa 2 lần (600ms, 1500ms) khi server đang cold-start hoặc mất kết nối tạm thời
    if (originalRequest && isTransientNetworkError(error)) {
      const retryCount = originalRequest._transientRetryCount ?? 0;
      if (retryCount < TRANSIENT_RETRY_DELAYS_MS.length) {
        originalRequest._transientRetryCount = retryCount + 1;
        await new Promise((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAYS_MS[retryCount]));
        return AXIOS_INSTANCE(originalRequest);
      }
    }

    // Không có response sau khi đã retry → đánh dấu unreachable
    if (!error.response) {
      const appMode = useAppModeStore.getState();
      if (!appMode.isServerUnreachable) {
        appMode.setServerUnreachable(true);
        toast.error('Cannot connect to the server. Please check your network.', {
          id: 'network-error',
        });
      }
      return Promise.reject(error);
    }

    const { status, data } = error.response;
    if (!originalRequest) {
      return Promise.reject(error);
    }

    const isLoginRequest = originalRequest?.url?.includes('/api/auth/login');
    const isRefreshRequest = originalRequest?.url?.includes('/api/auth/refresh');

    const hasSessionToken = Boolean(getAuthState().accessToken);

    // Chỉ kích hoạt refresh flow khi user thực sự đang có phiên đăng nhập (hasSessionToken).
    // Khi đang ở Device-First / Local Mode chưa login, tuyệt đối không refresh hay đá về /auth/login.
    const shouldRefresh =
      status === 401 &&
      hasSessionToken &&
      !isLoginRequest &&
      !isRefreshRequest &&
      !originalRequest._retry;

    if (shouldRefresh) {
      return handleTokenRefresh(originalRequest);
    }

    // Không hiển thị toast cho 401 (đã xử lý ở refresh flow hoặc là login fail)
    if (status !== 401) {
      handleApiError(status, data as Record<string, unknown> | null);
    }

    return Promise.reject(error);
  }
);

// -----------------------------------------------------------------------------
// Orval Mutator
// -----------------------------------------------------------------------------
export const customInstance = <T>(config: AxiosRequestConfig): Promise<T> => {
  const method = config.method?.toUpperCase();
  const hasPayloadMethod = method === 'POST' || method === 'PUT' || method === 'PATCH';
  const data = hasPayloadMethod && config.data === undefined ? {} : config.data;

  const source = axios.CancelToken.source();
  const promise = AXIOS_INSTANCE({ ...config, data, cancelToken: source.token }).then(
    (response) => response.data
  );
  // @ts-expect-error - attach cancel for React Query
  promise.cancel = () => {
    source.cancel('Query was cancelled');
  };
  return promise;
};
