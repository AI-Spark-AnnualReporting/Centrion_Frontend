import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { redirectToApp, shouldStayInCentriton } from "@/lib/appRouting";
import { isFeatureVisible } from "@/lib/features";
import type { FeatureKey } from "@/constants/features";
import type { AuthUser } from "@/types/auth";

const CHANGE_PASSWORD_PATH = "/change-password";
const ONBOARDING_PATH = "/onboarding";
export const SPARK_COMPANIES_PATH = "/companies";
export const TRANSLATOR_PATH = "/translator";
export const VALIDATOR_PATH = "/annual-report-validator";
/** The Hub and its threads. */
function isHubPath(pathname: string): boolean {
  return pathname === "/comms" || pathname.startsWith("/communications/threads/");
}
// Home of the platform owner (`spark_admin`): dashboard + licenses.
export const SPARK_ADMIN_PATH = "/spark";

export function ProtectedRoute({
  children,
  requiredRole,
  requiredFeature,
}: {
  children?: ReactNode;
  // Single role or a list of roles allowed on the route.
  requiredRole?: AuthUser["role"] | AuthUser["role"][];
  // Gate on the backend-computed visible_features list instead of/alongside role.
  requiredFeature?: FeatureKey;
}) {
  const { user, loading, actingCompany } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen text-[13px] text-[#5A6080]">
        Loading…
      </div>
    );
  }

  // Remember the page asked for (e.g. a link in an email) so login can return to it.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  // Force first-login users to set a permanent password before they can
  // see any other authenticated page. The change-password screen itself is
  // exempt so the user can actually complete the rotation.
  const onChangePasswordPage = location.pathname === CHANGE_PASSWORD_PATH;
  if (user.must_change_password && !onChangePasswordPage) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
  }
  // Conversely, a user who's already rotated their password shouldn't be
  // able to revisit the rotation screen by URL — bounce them to the app.
  if (!user.must_change_password && onChangePasswordPage) {
    return <Navigate to="/dashboard" replace />;
  }

  // Users whose default app is the other workspace (spark_studio) never
  // belong in Centriyon. Bounce them out regardless of how they got here
  // (login, bookmark, refresh). Gated on !must_change_password so a
  // freshly-invited user can still complete the forced rotation above before
  // being handed off.
  if (!shouldStayInCentriton(user) && !user.must_change_password) {
    // Async (it asks the server for a SAR session first); it guards itself
    // against running once per render.
    void redirectToApp(user.default_app!, location.pathname);
    return null; // render nothing while the hard redirect happens
  }

  // Spark's platform owner (`spark_admin`) belongs to no company, so every
  // other page — all of which read a company off the JWT — has nothing to show
  // them. Pin them to /spark here so login, a bookmark and a refresh all land
  // the same place. The change-password page is exempt: the rotation gate
  // above sends them there, and pinning it back would loop forever.
  if (
    user.role === "spark_admin" &&
    !onChangePasswordPage &&
    !location.pathname.startsWith(SPARK_ADMIN_PATH)
  ) {
    return <Navigate to={SPARK_ADMIN_PATH} replace />;
  }

  // Onboarding gate — only self-registered admins who haven't finished it.
  // Strict === checks so older sessions (field absent/undefined) are never
  // bounced; invited users (project_manager / department_user) skip it.
  const onOnboardingPage = location.pathname === ONBOARDING_PATH;
  if (
    user.role === "admin" &&
    user.onboarding_completed === false &&
    !onOnboardingPage
  ) {
    return <Navigate to={ONBOARDING_PATH} replace />;
  }
  // Spark staff run this wizard for companies they create, over and over, so
  // their own completed flag must not lock them out of it.
  if (
    onOnboardingPage &&
    user.onboarding_completed === true &&
    user.role !== "spark_internal"
  ) {
    return <Navigate to="/dashboard" replace />;
  }

  // Spark staff have no company until they pick one, so every company-scoped
  // page below would render empty or 403. Send them to the directory instead.
  //
  // This one gate replaces role-aware handling at all six places that assume
  // /dashboard is home (the three bounces above, the two gates below,
  // AuthPages' post-login navigate('/') and the index route): they all land on
  // /dashboard, which lands here. /companies and the wizard are the exemptions.
  if (
    user.role === "spark_internal" &&
    !actingCompany &&
    location.pathname !== SPARK_COMPANIES_PATH &&
    // These two belong to no client: Spark may use them before picking one.
    location.pathname !== TRANSLATOR_PATH &&
    location.pathname !== VALIDATOR_PATH &&
    // Pages shared with them come from every client, so the Hub lists those.
    !isHubPath(location.pathname) &&
    // Same exemption as spark_admin above: the rotation gate sends a new Spark
    // staff member here, and bouncing them to /companies would loop forever.
    !onChangePasswordPage &&
    !onOnboardingPage
  ) {
    return <Navigate to={SPARK_COMPANIES_PATH} replace />;
  }

  // Role gate (e.g. the Admin Console). Non-matching roles bounce to the app.
  if (requiredRole) {
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (!allowed.includes(user.role)) {
      return <Navigate to="/dashboard" replace />;
    }
  }

  // Feature gate — defense-in-depth against direct URL navigation to a route
  // whose nav item is already hidden by visible_features.
  if (requiredFeature && !isFeatureVisible(user, requiredFeature)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children ?? <Outlet />}</>;
}

export default ProtectedRoute;
