import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const { verifyEmail } = useAuth();
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    if (!token) {
      setStatus("error");
      setMessage("This verification link has no token.");
      return;
    }

    verifyEmail(token)
      .then(() => {
        setStatus("success");
        setMessage("Your email address is verified. You are now signed in.");
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err.message || "Could not verify your email address.");
      });
  }, [token, verifyEmail]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-emerald-50 py-12 px-4">
      <div className="max-w-md mx-auto bg-white rounded-2xl shadow-xl p-8 text-center space-y-4">
        {status === "loading" && (
          <>
            <Loader2 className="mx-auto text-green-600 animate-spin" size={40} />
            <h1 className="text-2xl font-bold">Verifying your email</h1>
            <p className="text-gray-600">Please wait.</p>
          </>
        )}
        {status === "success" && (
          <>
            <CheckCircle2 className="mx-auto text-green-600" size={40} />
            <h1 className="text-2xl font-bold">Email verified</h1>
            <p className="text-gray-600">{message}</p>
            <Link
              to="/"
              className="inline-block bg-green-600 text-white px-5 py-3 rounded-lg"
            >
              Continue shopping
            </Link>
          </>
        )}
        {status === "error" && (
          <>
            <XCircle className="mx-auto text-red-500" size={40} />
            <h1 className="text-2xl font-bold">Verification failed</h1>
            <p className="text-gray-600">{message}</p>
            <p className="text-gray-600 text-sm">
              You can request a new verification email from the login page.
            </p>
            <Link
              to="/login"
              className="inline-block bg-green-600 text-white px-5 py-3 rounded-lg"
            >
              Go to login
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default VerifyEmail;
