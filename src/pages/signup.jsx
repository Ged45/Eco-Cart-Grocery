import { useState } from 'react';
import { motion } from 'framer-motion';
import {
Mail,
Lock,
Eye,
EyeOff,
User,
Phone,
ArrowLeft,
UserPlus,
Check
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';


export function Signup() {
const navigate = useNavigate();
  const { register, resendVerification } = useAuth();

const [formData, setFormData] = useState({
fullName: '',
email: '',
phone: '',
password: '',
confirmPassword: '',
});

const [showPassword, setShowPassword] = useState(false);
const [showConfirmPassword, setShowConfirmPassword] = useState(false);
const [isLoading, setIsLoading] = useState(false);
const [errors, setErrors] = useState({});
const [agreedToTerms, setAgreedToTerms] = useState(false);
const [pending, setPending] = useState(null);
const [resendMessage, setResendMessage] = useState('');

const handleResend = async () => {
if (!pending?.email) return;
setResendMessage('Sending...');
try {
  await resendVerification(pending.email);
  setResendMessage('If the account exists and is not verified, a new verification email was sent.');
} catch (err) {
  setResendMessage(err.message || 'Could not send the verification email.');
}
};

const handleChange = (e) => {
const { name, value } = e.target;

setFormData(prev => ({
...prev,
[name]: value
}));

if (errors[name]) {
setErrors(prev => ({
...prev,
[name]: ''
}));
}
};

const validateForm = () => {
const newErrors = {};

if (!formData.fullName.trim()) {
newErrors.fullName = 'Full name is required';
}

if (!formData.email.trim()) {
newErrors.email = 'Email is required';
} else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
newErrors.email = 'Enter a valid email';
}

if (!formData.phone.trim()) {
newErrors.phone = 'Phone number is required';
}

if (!formData.password) {
newErrors.password = 'Password is required';
} else if (formData.password.length < 8) {
newErrors.password = 'Minimum 8 characters';
}

if (formData.password !== formData.confirmPassword) {
newErrors.confirmPassword = 'Passwords do not match';
}

if (!agreedToTerms) {
newErrors.terms = 'You must agree to terms';
}

setErrors(newErrors);
return Object.keys(newErrors).length === 0;
};

const handleSubmit = async (e) => {
e.preventDefault();

if (!validateForm()) return;

setIsLoading(true);
try {
  const payload = await register({
    fullName: formData.fullName.trim(),
    email: formData.email.trim(),
    phone: formData.phone.trim(),
    password: formData.password,
  });
  if (payload?.requiresEmailVerification) {
    setPending({
      email: payload.user?.email ?? formData.email.trim(),
      emailSent: payload.verificationEmailSent !== false,
    });
    return;
  }
  if (payload?.user) {
    navigate(payload.user.role === 'ADMIN' ? '/admin' : '/');
  }
} catch (err) {
  setErrors({ submit: err.message || 'Could not create the account.' });
} finally {
  setIsLoading(false);
}
};

return (
<div className="min-h-screen bg-gradient-to-br from-green-50 to-emerald-50 py-12 px-4">
<motion.div
initial={{ opacity: 0, y: 20 }}
animate={{ opacity: 1, y: 0 }}
className="max-w-md mx-auto"
>
{/* Back */}
<Link to="/">
<motion.button
whileHover={{ x: -4 }}
whileTap={{ scale: 0.95 }}
className="flex items-center gap-2 text-gray-600 mb-6"
>
<ArrowLeft size={16} />
Back to Shop
</motion.button>
</Link>

{/* Card */}
<motion.div
initial={{ scale: 0.95 }}
animate={{ scale: 1 }}
className="bg-white rounded-2xl shadow-xl p-8"
>
{/* Header */}
<div className="text-center mb-6">
<UserPlus className="mx-auto mb-3 text-green-600" size={32} />
<h1 className="text-2xl font-bold">Create Account</h1>
<p className="text-gray-600">Join Eco-Cart</p>
</div>

{pending ? (
<div className="space-y-4 text-center">
<Mail className="mx-auto text-green-600" size={40} />
<h2 className="text-xl font-bold">Check your email</h2>
<p className="text-gray-600 text-sm">
We sent a verification link to <strong>{pending.email}</strong> using Brevo. Open the link to activate your account, then log in.
</p>
{!pending.emailSent && (
<p className="bg-amber-50 border border-amber-200 text-amber-700 px-4 py-3 rounded-lg text-sm">
The verification email could not be sent right now. You can request a new link below.
</p>
)}
{resendMessage && (
<p className="text-sm text-gray-600">{resendMessage}</p>
)}
<button
type="button"
onClick={handleResend}
className="w-full bg-green-600 text-white py-3 rounded-lg"
>
Resend verification email
</button>
<Link to="/login" className="block text-green-600">Go to login</Link>
</div>
) : (
<form onSubmit={handleSubmit} className="space-y-4">

{/* Name */}
<input
name="fullName"
placeholder="Full Name"
value={formData.fullName}
onChange={handleChange}
className="w-full p-3 border rounded-lg"
/>
{errors.fullName && <p className="text-red-500 text-sm">{errors.fullName}</p>}

{/* Email */}
<input
name="email"
placeholder="Email"
value={formData.email}
onChange={handleChange}
className="w-full p-3 border rounded-lg"
/>
{errors.email && <p className="text-red-500 text-sm">{errors.email}</p>}

{/* Phone */}
<input
name="phone"
placeholder="Phone"
value={formData.phone}
onChange={handleChange}
className="w-full p-3 border rounded-lg"
/>
{errors.phone && <p className="text-red-500 text-sm">{errors.phone}</p>}

{/* Password */}
<div className="relative">
<input
type={showPassword ? 'text' : 'password'}
name="password"
placeholder="Password"
value={formData.password}
onChange={handleChange}
className="w-full p-3 border rounded-lg"
/>
<button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-3">
{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
</button>
</div>
{errors.password && <p className="text-red-500 text-sm">{errors.password}</p>}

{/* Confirm Password */}
<div className="relative">
<input
type={showConfirmPassword ? 'text' : 'password'}
name="confirmPassword"
placeholder="Confirm Password"
value={formData.confirmPassword}
onChange={handleChange}
className="w-full p-3 border rounded-lg"
/>
<button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-3">
{showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
</button>
</div>
{errors.confirmPassword && <p className="text-red-500 text-sm">{errors.confirmPassword}</p>}

{/* Terms */}
<label className="flex items-center gap-2 text-sm">
<input
type="checkbox"
checked={agreedToTerms}
onChange={(e) => setAgreedToTerms(e.target.checked)}
/>
I agree to terms
</label>
{errors.terms && <p className="text-red-500 text-sm">{errors.terms}</p>}
{errors.submit && (
<div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm">
{errors.submit}
</div>
)}

{/* Submit */}
<button
disabled={isLoading}
className="w-full bg-green-600 text-white py-3 rounded-lg"
>
{isLoading ? 'Creating...' : 'Create Account'}
</button>
</form>
)}

{/* Login link */}
<p className="mt-4 text-center text-sm">
Already have an account? <Link to="/login" className="text-green-600">Login</Link>
</p>
</motion.div>
</motion.div>
</div>
);
}
export default Signup;