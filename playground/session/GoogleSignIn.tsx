import type { AnchorHTMLAttributes, Ref } from "react";
import googleMark from "./google-g.svg";
import styles from "./GoogleSignIn.module.css";

interface GoogleSignInProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** The server's sign-in route, with the page to come back to. */
  readonly href: string;
  readonly ref?: Ref<HTMLAnchorElement>;
}

/**
 * A link to the server's sign-in route, drawn by Google's rules for a custom button: its own mark, untouched and
 * in colour, and its fill, border and text colours in each theme. Ready to copy into a product with its two files.
 *
 * @see https://developers.google.com/identity/branding-guidelines
 */
export function GoogleSignIn({ children = "Continue with Google", ...rest }: GoogleSignInProps) {
  return (
    <a {...rest} className={styles.google}>
      <img src={googleMark} alt="" width={20} height={20} />
      <span>{children}</span>
    </a>
  );
}
