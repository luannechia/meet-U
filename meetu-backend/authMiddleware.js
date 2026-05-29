const { createClient } = require('@supabase/supabase-js');

//verifying tokens
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  const token = authHeader.split(' ')[1];

  // Ask Supabase to validate this user token directly
  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    console.log("❌ Supabase Auth Middleware Error:", error ? error.message : "No user found");
    return res.status(403).json({ error: 'Invalid or expired token.' });
  }

  req.user = user;
  next();
};

module.exports = requireAuth;