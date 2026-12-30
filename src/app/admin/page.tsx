import Link from "next/link";
import { auth, signIn } from "@/auth";
import { isAdminEmail } from "@/lib/state";
import AdminSettings from "@/components/AdminSettings";
export const dynamic="force-dynamic";
export default async function AdminPage(){
  const session=await auth();
  if(!session?.user?.id){
    return <main className="admin-shell"><h1>Trackflix admin</h1><p>Sign in with your Google admin account.</p>
      <form action={async()=>{"use server";await signIn("google",{redirectTo:"/admin"});}}>
      <button className="google-btn" type="submit">Sign in with Google</button></form>
      <p><Link href="/">← Back to Trackflix</Link></p></main>;
  }
  if(!isAdminEmail(session.user.email)){
    return <main className="admin-shell"><h1>Not authorized</h1>
      <p>This account is not a Trackflix admin. Ask an admin to add your email to ADMIN_EMAILS.</p>
      <p><Link href="/">← Back to Trackflix</Link></p></main>;
  }
  return <AdminSettings email={session.user.email??""}/>;
}
