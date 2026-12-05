const roles = new Set(["owner", "manager", "sales", "coach"]);

export async function resolveStaff(db, user, owners) {
  const email = user?.email?.toLowerCase();
  if (!email || !user.email_confirmed_at) return null;
  if (owners.has(email)) return { userId: user.id, name: email, role: "owner" };
  if (!user.id || typeof db?.from !== "function") return null;
  const { data, error } = await db
    .from("fwb_staff_profiles")
    .select("display_name,role,sales_role,coach_key")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  if (!roles.has(data?.role)) return null;
  return {
    userId: user.id,
    name: data.display_name,
    role: data.role,
    salesRole: data.sales_role,
    coachKey: data.coach_key,
  };
}

export function requireRole(...permitted) {
  return (req, res, next) => {
    if (!permitted.includes(req.staff?.role))
      return res
        .status(403)
        .json({ error: "This page is outside your workspace." });
    next();
  };
}
