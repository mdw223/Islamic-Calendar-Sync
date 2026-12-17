import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useUser } from "../../../contexts/UserContext";
import { useCalendar } from "../../../contexts/CalendarContext";
import {
  errorOutlineSx,
  useErrorFeedback,
  useNotifyError,
} from "../../../contexts/ErrorFeedback";
import APIClient from "../../../util/ApiClient";
import { validateUserEmail } from "../../../models/User";

const EMAIL_CHANGE_PENDING_MESSAGE =
  "Check the new email to confirm the change. A notice was also sent to your current email.";

const EMAIL_CHANGE_MESSAGES = {
  confirmed: "Your email has been updated.",
  "confirmed-google":
    "Your email has been updated. Google sign-in was disconnected. Sign in with a magic link if you need to, then use Switch to Google. The Google account can use a different address.",
  expired: "That email confirmation link has expired. Request the change again from Settings.",
  taken: "That email is already in use, so the change was not applied.",
  invalid: "That email confirmation link is invalid or has already been used.",
};

const GOOGLE_LINK_MESSAGES = {
  connected:
    "You now sign in with Google. This account keeps its current email address.",
  conflict:
    "That Google account already belongs to another Islamic Calendar Sync account.",
  failed:
    "Google sign-in could not be connected. If this account signs in with email, use Switch to Google to try again.",
};

function isSuccessNotice(notice) {
  return (
    notice === EMAIL_CHANGE_MESSAGES.confirmed ||
    notice === EMAIL_CHANGE_MESSAGES["confirmed-google"] ||
    notice === EMAIL_CHANGE_PENDING_MESSAGE ||
    notice === GOOGLE_LINK_MESSAGES.connected
  );
}

function isErrorNotice(notice) {
  return (
    notice === EMAIL_CHANGE_MESSAGES.expired ||
    notice === EMAIL_CHANGE_MESSAGES.taken ||
    notice === EMAIL_CHANGE_MESSAGES.invalid ||
    notice === GOOGLE_LINK_MESSAGES.conflict ||
    notice === GOOGLE_LINK_MESSAGES.failed
  );
}

const LANGUAGE_OPTIONS = ["en", "ar", "ur", "fr", "tr", "id"];
const SECTION_SCROLL_MARGIN = "160px";

const SECTION_HASHES = {
  profile: "profile",
  subscription: "calendar-subscription",
  locations: "saved-locations",
  danger: "danger-zone",
};

export default function Settings() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    userLocations,
    subscriptions,
    setSubscriptions,
    deleteAccount,
    saveUserProfile,
    addUserLocation,
    removeUserLocation,
    refreshUser,
  } = useUser();

  const { generatedYearsRange } = useCalendar();
  const isLoggedIn = user?.isLoggedIn;
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [language, setLanguage] = useState(user?.language ?? "en");
  const [use24HourTime, setUse24HourTime] = useState(!!user?.use24HourTime);
  const [showArabicEventText, setShowArabicEventText] = useState(
    user?.showArabicEventText !== false,
  );
  const [locationName, setLocationName] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC",
  );
  const notifyError = useNotifyError();
  const [profileError, setProfileError] = useErrorFeedback();
  const [locationError, setLocationError] = useErrorFeedback();
  const [dangerError, setDangerError] = useErrorFeedback();
  const [emailChangeNotice, setEmailChangeNotice] = useState("");
  const [saved, setSaved] = useState(false);
  const [isLookingUpCity, setIsLookingUpCity] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteWorking, setDeleteWorking] = useState(false);

  const profileSectionRef = useRef(null);
  const subscriptionSectionRef = useRef(null);
  const locationsSectionRef = useRef(null);
  const dangerSectionRef = useRef(null);
  const skipNextHashScrollRef = useRef(false);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [subscriptionActionError, setSubscriptionActionError] =
    useErrorFeedback();
  const [maxActiveUrls, setMaxActiveUrls] = useState(3);

  const currentHash = location.hash.replace(/^#/, "");
  const sectionRefs = useMemo(
    () => ({
      [SECTION_HASHES.profile]: profileSectionRef,
      [SECTION_HASHES.subscription]: subscriptionSectionRef,
      [SECTION_HASHES.locations]: locationsSectionRef,
      [SECTION_HASHES.danger]: dangerSectionRef,
    }),
    [],
  );

  const sectionNavItems = useMemo(
    () => [
      {
        id: SECTION_HASHES.profile,
        label: "Profile",
      },
      ...(isLoggedIn
        ? [
            {
              id: SECTION_HASHES.subscription,
              label: "Calendar subscription",
            },
          ]
        : []),
      {
        id: SECTION_HASHES.locations,
        label: "Saved Locations",
      },
      ...(isLoggedIn
        ? [
            {
              id: SECTION_HASHES.danger,
              label: "Danger Zone",
            },
          ]
        : []),
    ],
    [isLoggedIn],
  );

  const loadSubscriptionUrls = useCallback(async () => {
    if (!isLoggedIn) return;
    setSubscriptionLoading(true);
    setSubscriptionActionError("");
    try {
      const data = await APIClient.getSubscriptionUrls();
      setSubscriptions(data?.subscriptionUrls ?? []);
      setMaxActiveUrls(data?.maxActiveUrls ?? 3);
    } catch (e) {
      setSubscriptionActionError(
        e?.message ?? "Could not load subscription URLs.",
      );
    } finally {
      setSubscriptionLoading(false);
    }
  }, [isLoggedIn, setSubscriptions]);

  useEffect(() => {
    setName(user?.name ?? "");
    setEmail(user?.email ?? "");
    setLanguage(user?.language ?? "en");
    setUse24HourTime(!!user?.use24HourTime);
    setShowArabicEventText(user?.showArabicEventText !== false);
  }, [user]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const emailChange = params.get("emailChange");
    const googleLink = params.get("googleLink");
    if (!emailChange && !googleLink) return;

    if (emailChange) {
      const notice = EMAIL_CHANGE_MESSAGES[emailChange];
      if (notice) {
        setEmailChangeNotice(notice);
        if (isErrorNotice(notice)) {
          notifyError(notice);
        }
      }

      if (emailChange === "confirmed" || emailChange === "confirmed-google") {
        refreshUser().catch(() => {});
      }
      params.delete("emailChange");
    }

    if (googleLink) {
      const notice = GOOGLE_LINK_MESSAGES[googleLink];
      if (notice) {
        setEmailChangeNotice(notice);
        if (isErrorNotice(notice)) {
          notifyError(notice);
        }
      }
      if (googleLink === "connected") {
        refreshUser().catch(() => {});
      }
      params.delete("googleLink");
    }

    const nextSearch = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
        hash: location.hash || "profile",
      },
      { replace: true },
    );
  }, [
    location.hash,
    location.pathname,
    location.search,
    navigate,
    notifyError,
    refreshUser,
  ]);

  useEffect(() => {
    loadSubscriptionUrls();
  }, [loadSubscriptionUrls]);

  useEffect(() => {
    if (skipNextHashScrollRef.current) {
      skipNextHashScrollRef.current = false;
      return;
    }

    if (!currentHash) {
      return;
    }

    const targetRef = sectionRefs[currentHash];
    const targetElement = targetRef?.current;
    if (!targetElement) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      targetElement.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      if (typeof targetElement.focus === "function") {
        targetElement.focus({ preventScroll: true });
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [currentHash, isLoggedIn, sectionRefs]);

  const supportedTimezones = useMemo(
    () =>
      typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("timeZone")
        : ["UTC"],
    [],
  );

  const scrollToSection = useCallback(
    (sectionId) => {
      const targetRef = sectionRefs[sectionId];
      const targetElement = targetRef?.current;
      if (!targetElement) {
        return;
      }

      skipNextHashScrollRef.current = true;
      if (currentHash !== sectionId) {
        navigate({
          pathname: location.pathname,
          search: location.search,
          hash: sectionId,
        });
      }

      targetElement.scrollIntoView({ behavior: "smooth", block: "start" });
      if (typeof targetElement.focus === "function") {
        targetElement.focus({ preventScroll: true });
      }
    },
    [currentHash, location.pathname, location.search, navigate, sectionRefs],
  );

  async function handleSaveProfile() {
    setProfileError("");
    setEmailChangeNotice("");
    const previousLanguage = user?.language ?? "en";
    const languageChanged = previousLanguage !== language;
    const trimmedEmail = email.trim();

    if (isLoggedIn && !validateUserEmail(trimmedEmail)) {
      setProfileError("Please provide a valid email address.");
      return;
    }

    try {
      const updates = {};
      if (name !== (user?.name ?? "")) updates.name = name;
      if (language !== (user?.language ?? "en")) updates.language = language;
      if (use24HourTime !== !!user?.use24HourTime) {
        updates.use24HourTime = use24HourTime;
      }
      if (showArabicEventText !== (user?.showArabicEventText !== false)) {
        updates.showArabicEventText = showArabicEventText;
      }
      if (isLoggedIn) {
        updates.email = trimmedEmail;
      }

      const result = await saveUserProfile(updates);
      if (result?.emailChangePending) {
        setEmailChangeNotice(result.message || EMAIL_CHANGE_PENDING_MESSAGE);
      } else if (result?.message && result.emailChangePending === false) {
        setEmailChangeNotice(result.message);
      }
    } catch (err) {
      setProfileError(err?.message ?? "Failed to save profile.");
      return;
    }

    setSaved(true);
    setTimeout(() => setSaved(false), 2000);

    // Refresh only when language changes so translation state updates.
    if (!languageChanged) {
      return;
    }

    if (language === "en") {
      document.cookie =
        "googtrans=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT";
      window.location.reload();
    } else {
      const expiryDate = new Date();
      expiryDate.setTime(expiryDate.getTime() + 365 * 24 * 60 * 60 * 1000); // 1 year
      document.cookie = `googtrans=/auto/${language};path=/;expires=${expiryDate.toUTCString()}`;
      window.location.reload();
    }
  }

  async function handleAddLocation() {
    setLocationError("");
    if (!locationName.trim()) {
      setLocationError("Location name is required.");
      return;
    }
    try {
      await addUserLocation({
        name: locationName.trim(),
        latitude: latitude || null,
        longitude: longitude || null,
        timezone,
        isDefault: userLocations.length === 0,
      });
      setLocationName("");
      setLatitude("");
      setLongitude("");
    } catch (err) {
      setLocationError(err.message ?? "Failed to add location.");
    }
  }

  async function handleLookupCity() {
    setLocationError("");
    const query = cityQuery.trim();
    if (!query) {
      setLocationError("Enter a city name to look up.");
      return;
    }

    setIsLookingUpCity(true);
    try {
      const response = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`,
      );
      if (!response.ok) {
        throw new Error("City lookup failed.");
      }

      const data = await response.json();
      const match = data?.results?.[0];
      if (!match) {
        throw new Error("City not found. Try a more specific name.");
      }

      setLocationName(match.name ?? query);
      setLatitude(match.latitude != null ? String(match.latitude) : "");
      setLongitude(match.longitude != null ? String(match.longitude) : "");
      if (match.timezone) {
        setTimezone(match.timezone);
      }
    } catch (err) {
      setLocationError(err.message ?? "Failed to look up city.");
    } finally {
      setIsLookingUpCity(false);
    }
  }

  async function handleRevokeSubscription(subscriptionTokenId) {
    setSubscriptionActionError("");
    try {
      await APIClient.revokeSubscription(subscriptionTokenId);
      await loadSubscriptionUrls();
    } catch (e) {
      setSubscriptionActionError(
        e?.message ?? "Failed to revoke subscription.",
      );
    }
  }

  async function copySubscriptionUrl(subscriptionUrl) {
    if (!subscriptionUrl) return;
    try {
      await navigator.clipboard.writeText(subscriptionUrl);
    } catch {
      setSubscriptionActionError("Could not copy to clipboard.");
    }
  }

  function closeDeleteDialog() {
    if (deleteWorking) return;
    setDeleteDialogOpen(false);
    setDeleteConfirmText("");
  }

  async function handleDeleteAccount() {
    if (deleteWorking) return;
    setDangerError("");
    setDeleteWorking(true);
    try {
      await deleteAccount();
      closeDeleteDialog();
      navigate("/");
    } catch (err) {
      setDangerError(err?.message ?? "Failed to delete account.");
    } finally {
      setDeleteWorking(false);
    }
  }

  const isEmailAuth =
    isLoggedIn &&
    (user?.authProviderTypeId === 4 || user?.authProviderName === "Email");
  const emailChangeIsError = isErrorNotice(emailChangeNotice);

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: 900,
        mx: "auto",
        px: { xs: 1.5, sm: 3 },
        py: { xs: 1.5, sm: 3 },
        display: "grid",
        gap: { xs: 1.5, sm: 2 },
        minWidth: 0,
      }}
    >
      <Typography
        variant="h4"
        sx={{ fontSize: { xs: "1.9rem", sm: "2.125rem" } }}
      >
        Settings
      </Typography>

      <Paper
        variant="outlined"
        sx={{
          p: { xs: 1, sm: 1.5 },
          position: "sticky",
          top: { xs: 64, sm: 72 },
          zIndex: (theme) => theme.zIndex.appBar - 1,
          bgcolor: "background.paper",
          minWidth: 0,
        }}
      >
        <Box component="nav" aria-label="Settings sections">
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{
              overflowX: "auto",
              pb: 0.25,
              flexWrap: { xs: "wrap", sm: "nowrap" },
            }}
          >
            {sectionNavItems.map((section) => {
              const isActive = currentHash === section.id;
              return (
                <Button
                  key={section.id}
                  size="small"
                  variant={isActive ? "contained" : "text"}
                  color={isActive ? "primary" : "inherit"}
                  onClick={() => scrollToSection(section.id)}
                  aria-current={isActive ? "location" : undefined}
                  sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
                >
                  {section.label}
                </Button>
              );
            })}
          </Stack>
        </Box>
      </Paper>

      <Paper
        component="section"
        id={SECTION_HASHES.profile}
        ref={profileSectionRef}
        tabIndex={-1}
        aria-labelledby="settings-profile-title"
        variant="outlined"
        sx={{
          p: { xs: 1.5, sm: 2 },
          scrollMarginTop: SECTION_SCROLL_MARGIN,
          minWidth: 0,
          ...errorOutlineSx(!!profileError || emailChangeIsError),
        }}
      >
        <Typography
          id="settings-profile-title"
          component="h2"
          variant="h6"
          sx={{ mb: 2 }}
        >
          Profile
        </Typography>
        <Stack spacing={2}>
          {!!profileError && <Alert severity="error">{profileError}</Alert>}
          {emailChangeNotice && (
            <Alert
              severity={isSuccessNotice(emailChangeNotice) ? "success" : "info"}
              onClose={() => setEmailChangeNotice("")}
            >
              {emailChangeNotice}
            </Alert>
          )}
          {isLoggedIn && user?.pendingEmail && (
            <Alert severity="info">
              A confirmation link was sent to {user.pendingEmail}. A notice was
              also sent to your current email. Your login email stays {user.email}{" "}
              until the new address is confirmed. Save profile with your current
              email to cancel the pending change.
              {(user?.authProviderTypeId === 1 || user?.authProviderName === "Google") && (
                <>
                  {" "}
                  When you confirm, you can sign in with Google or switch to
                  email sign-in. Google can use a different address. Choosing
                  email sign-in disconnects Google.
                </>
              )}
            </Alert>
          )}
          {isLoggedIn && (
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              fullWidth
            />
          )}
          {isLoggedIn && (
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              helperText={
                user?.pendingEmail
                  ? `Confirmation pending for ${user.pendingEmail}. This field stays your current login email until you confirm.`
                  : undefined
              }
              fullWidth
            />
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Uses Google Translate for language translation. Select your
            preferred language.
          </Typography>
          <FormControl fullWidth>
            <InputLabel id="language-label">Language</InputLabel>
            <Select
              labelId="language-label"
              label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {LANGUAGE_OPTIONS.map((value) => (
                <MenuItem key={value} value={value}>
                  {value.toUpperCase()}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControlLabel
            control={
              <Checkbox
                checked={use24HourTime}
                onChange={(e) => setUse24HourTime(e.target.checked)}
              />
            }
            label="Use 24-hour time"
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={showArabicEventText}
                onChange={(e) => setShowArabicEventText(e.target.checked)}
              />
            }
            label="Show Arabic in Islamic event titles and definitions"
          />
          <TextField
            label="Authentication Method"
            value={user?.authProviderName ?? "Guest"}
            fullWidth
            InputProps={{ readOnly: true }}
          />
          {isEmailAuth && (
            <Box>
              <Button
                variant="outlined"
                onClick={() => {
                  window.location.href = APIClient.getGoogleLinkUrl();
                }}
                sx={{ width: { xs: "100%", sm: "auto" } }}
              >
                Switch to Google
              </Button>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                You can sign in with a Google account that uses a different
                address. Your Islamic Calendar Sync email stays the same.
              </Typography>
            </Box>
          )}
          <TextField
            label="Generated Years"
            value={
              !isLoggedIn
                ? generatedYearsRange?.start != null &&
                  generatedYearsRange?.end != null
                  ? `${generatedYearsRange.start} - ${generatedYearsRange.end}`
                  : "Not generated yet"
                : user?.generatedYearsStart != null &&
                    user?.generatedYearsEnd != null
                  ? `${user.generatedYearsStart} - ${user.generatedYearsEnd}`
                  : "Not generated yet"
            }
            fullWidth
            InputProps={{ readOnly: true }}
          />
          {isLoggedIn && (
            <TextField
              label="Last Login"
              value={
                user?.lastLogin
                  ? new Date(user.lastLogin).toLocaleString()
                  : "N/A"
              }
              fullWidth
              InputProps={{ readOnly: true }}
            />
          )}
          <Button
            variant="contained"
            onClick={handleSaveProfile}
            sx={{ width: { xs: "100%", sm: "auto" } }}
          >
            {saved ? "Saved" : "Save Profile"}
          </Button>
        </Stack>
      </Paper>

      {isLoggedIn && (
        <Paper
          component="section"
          id="calendar-subscription"
          ref={subscriptionSectionRef}
          tabIndex={-1}
          aria-labelledby="settings-calendar-subscription-title"
          variant="outlined"
          sx={{
            p: { xs: 1.5, sm: 2 },
            scrollMarginTop: SECTION_SCROLL_MARGIN,
            minWidth: 0,
            ...errorOutlineSx(!!subscriptionActionError),
          }}
        >
          <Typography
            id="settings-calendar-subscription-title"
            component="h2"
            variant="h6"
            sx={{ mb: 1 }}
          >
            Calendar subscription
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Revoke existing subscription URLs here. To create new URLs or update
            definitions for a URL, use Manage Subscriptions.
          </Typography>
          <Button
            variant="contained"
            size="small"
            sx={{ mb: 1.5, width: { xs: "100%", sm: "auto" } }}
            onClick={() => navigate("/subscriptions")}
          >
            Open Manage Subscriptions
          </Button>
          {subscriptionLoading && (
            <Typography variant="body2" color="text.secondary">
              Loading…
            </Typography>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Active URLs: {subscriptions.length}/{maxActiveUrls}
          </Typography>
          {!!subscriptionActionError && (
            <Alert severity="error" sx={{ mb: 1 }}>
              {subscriptionActionError}
            </Alert>
          )}
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            {subscriptions.map((subscription) => (
              <Paper
                key={subscription.subscriptionTokenId}
                variant="outlined"
                sx={{ p: 1.5, display: "grid", gap: 1, minWidth: 0 }}
              >
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {subscription.name || "Untitled subscription"}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Created{" "}
                  {new Date(Number(subscription.createdAt)).toLocaleString()}
                </Typography>
                <TextField
                  size="small"
                  fullWidth
                  label="Subscription URL"
                  value={subscription.subscriptionUrl}
                  InputProps={{ readOnly: true }}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  <Button
                    size="small"
                    variant="text"
                    onClick={() =>
                      copySubscriptionUrl(subscription.subscriptionUrl)
                    }
                    sx={{ width: { xs: "100%", sm: "auto" } }}
                  >
                    Copy URL
                  </Button>
                  <Button
                    size="small"
                    color="error"
                    variant="outlined"
                    onClick={() =>
                      handleRevokeSubscription(subscription.subscriptionTokenId)
                    }
                    sx={{ width: { xs: "100%", sm: "auto" } }}
                  >
                    Remove
                  </Button>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </Paper>
      )}

      <Paper
        component="section"
        id={SECTION_HASHES.locations}
        ref={locationsSectionRef}
        tabIndex={-1}
        aria-labelledby="settings-saved-locations-title"
        variant="outlined"
        sx={{
          p: { xs: 1.5, sm: 2 },
          scrollMarginTop: SECTION_SCROLL_MARGIN,
          minWidth: 0,
          ...errorOutlineSx(!!locationError),
        }}
      >
        <Typography
          id="settings-saved-locations-title"
          component="h2"
          variant="h6"
          sx={{ mb: 1 }}
        >
          Saved Locations ({userLocations.length}/3)
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Add up to 3 locations for event generation and sync.
        </Typography>
        <Stack spacing={1.5}>
          {!!locationError && <Alert severity="error">{locationError}</Alert>}
          <TextField
            label="City Lookup"
            value={cityQuery}
            onChange={(e) => setCityQuery(e.target.value)}
            placeholder="e.g. Istanbul"
            disabled={userLocations.length >= 3 || isLookingUpCity}
          />
          <Button
            variant="text"
            onClick={handleLookupCity}
            disabled={userLocations.length >= 3 || isLookingUpCity}
            sx={{ width: { xs: "100%", sm: "auto" } }}
          >
            {isLookingUpCity ? "Looking up city..." : "Auto-fill from city"}
          </Button>
          <TextField
            label="Location Name"
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            disabled={userLocations.length >= 3}
          />
          <TextField
            label="Latitude (optional)"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            disabled={userLocations.length >= 3}
          />
          <TextField
            label="Longitude (optional)"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            disabled={userLocations.length >= 3}
          />
          <FormControl fullWidth disabled={userLocations.length >= 3}>
            <InputLabel id="timezone-label">Timezone</InputLabel>
            <Select
              labelId="timezone-label"
              label="Timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {supportedTimezones.map((tz) => (
                <MenuItem key={tz} value={tz}>
                  {tz}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button
            variant="outlined"
            onClick={handleAddLocation}
            disabled={userLocations.length >= 3}
            sx={{ width: { xs: "100%", sm: "auto" } }}
          >
            Add Location
          </Button>

          {userLocations.map((location) => {
            const id = location.userlocationid ?? location.userLocationId;
            return (
              <Paper key={id} variant="outlined" sx={{ p: 1.5, minWidth: 0 }}>
                <Typography variant="subtitle2">{location.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {location.timezone}
                </Typography>
                <Button
                  size="small"
                  color="error"
                  onClick={() => removeUserLocation(id)}
                  sx={{ width: { xs: "100%", sm: "auto" } }}
                >
                  Remove
                </Button>
              </Paper>
            );
          })}
        </Stack>
      </Paper>

      {isLoggedIn && (
        <Paper
          component="section"
          id={SECTION_HASHES.danger}
          ref={dangerSectionRef}
          tabIndex={-1}
          aria-labelledby="settings-danger-zone-title"
          variant="outlined"
          sx={{
            p: { xs: 1.5, sm: 2 },
            borderColor: "error.main",
            scrollMarginTop: SECTION_SCROLL_MARGIN,
            minWidth: 0,
          }}
        >
          <Typography
            id="settings-danger-zone-title"
            component="h2"
            variant="h6"
            color="error"
            sx={{ mb: 1 }}
          >
            Danger Zone
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Deleting your account is permanent. All your account data and
            associated records will be removed.
          </Typography>
          {!!dangerError && (
            <Alert severity="error" sx={{ mb: 1.5 }}>
              {dangerError}
            </Alert>
          )}
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ justifyContent: "center", alignItems: "center" }}
          >
            <Button
              component={RouterLink}
              to="/data-policy"
              variant="outlined"
              sx={{ width: { xs: "100%", sm: "auto" } }}
            >
              Data Policy
            </Button>
            <Button
              color="error"
              variant="contained"
              onClick={() => {
                setDangerError("");
                setDeleteDialogOpen(true);
              }}
              sx={{ width: { xs: "100%", sm: "auto" } }}
            >
              Delete Account
            </Button>
          </Stack>
        </Paper>
      )}

      <Dialog
        open={deleteDialogOpen}
        onClose={closeDeleteDialog}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Delete your account?</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            This action is irreversible and will delete your profile, locations,
            subscriptions, calendar providers, and related account data.
          </DialogContentText>
          {!!dangerError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {dangerError}
            </Alert>
          )}
          <TextField
            autoFocus
            fullWidth
            label='Type "DELETE" to confirm'
            value={deleteConfirmText}
            disabled={deleteWorking}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDeleteDialog} disabled={deleteWorking}>
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={deleteWorking || deleteConfirmText !== "DELETE"}
            onClick={handleDeleteAccount}
          >
            {deleteWorking ? "Deleting..." : "Delete Account"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
