import { Outlet } from "react-router";
import { Box } from "@mui/material";
import GoogleTranslateWidget from "../components/GoogleTranslateWidget";
import { ErrorToastProvider } from "../contexts/ErrorFeedback";

export default function RootLayout() {
  return (
    <ErrorToastProvider>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          minHeight: "100vh",
        }}
      >
        <GoogleTranslateWidget />
        <Outlet />
      </Box>
    </ErrorToastProvider>
  );
}
