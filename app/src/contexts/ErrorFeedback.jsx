import {
  createContext,
  useCallback,
  useContext,
  useState,
} from "react";
import { Alert, Snackbar } from "@mui/material";

const ErrorToastContext = createContext(null);

export function errorOutlineSx(active) {
  if (!active) return {};
  return {
    border: 1,
    borderColor: "error.main",
  };
}

export function ErrorToastProvider({ children }) {
  const [toast, setToast] = useState({ open: false, message: "", id: 0 });

  const notifyError = useCallback((message) => {
    if (!message) return;
    setToast((current) => ({
      open: true,
      message,
      id: current.id + 1,
    }));
  }, []);

  const closeToast = useCallback(() => {
    setToast((current) => ({ ...current, open: false }));
  }, []);

  return (
    <ErrorToastContext.Provider value={notifyError}>
      {children}
      <Snackbar
        key={toast.id}
        open={toast.open}
        autoHideDuration={4000}
        onClose={closeToast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="error"
          variant="filled"
          onClose={closeToast}
          sx={{ width: "100%" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </ErrorToastContext.Provider>
  );
}

export function useNotifyError() {
  const notifyError = useContext(ErrorToastContext);
  if (!notifyError) {
    throw new Error("useNotifyError must be used within ErrorToastProvider");
  }
  return notifyError;
}

export function useErrorFeedback() {
  const notifyError = useNotifyError();
  const [message, setMessageState] = useState("");

  const setMessage = useCallback(
    (next) => {
      const value = next == null ? "" : String(next);
      setMessageState(value);
      if (value) notifyError(value);
    },
    [notifyError],
  );

  return [message, setMessage];
}
